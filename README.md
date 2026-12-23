# ♢ King of Diamonds

**Outsmart. Outplay. Outlast.** — A real-time, server-authoritative multiplayer beauty-contest strategy game inspired by the *King of Diamonds* concept from *Alice in Borderland*.

Built with **React 19**, **TypeScript**, **Socket.IO**, **Express 5**, **PostgreSQL**, and **Prisma**.

---

## Table of Contents

- [Overview](#overview)
- [Features](#features)
- [Game Rules](#game-rules)
- [AI Opponents](#ai-opponents)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started (Local Development)](#getting-started-local-development)
- [Environment Variables](#environment-variables)
- [Google OAuth Setup](#google-oauth-setup)
- [API & Real-Time Events](#api--real-time-events)
- [Testing & Quality Assurance](#testing--quality-assurance)
- [Security & Reliability](#security--reliability)
- [Deployment](#deployment)
- [Known Limitations & Scaling](#known-limitations--scaling)
- [Credits](#credits)

---

## Overview

In **King of Diamonds**, 2–4 players secretly pick an integer between **0** and **100** each round. The server computes the average of valid selections and multiplies it by a round multiplier (**0.80** in standard rounds, **0.70** in the final *King's Decree* round) to produce the target. The player closest to the target wins the round; everyone else loses **1 point**. Reach **−10** and you are eliminated.

Every calculation, timer, AI choice, winner determination, penalty, and elimination is computed exclusively on the backend. Opponent choices are **never** sent to clients before the reveal phase.

---

## Features

- **Real-time multiplayer** via Socket.IO with acknowledgements, timeouts, and single-snapshot state broadcasts
- **Public matchmaking** with automatic AI seat filling after timeout (waits for humans instead of starting prematurely)
- **Private & public rooms** with unique 5-character join codes, configurable rounds (5–12), player count (2–4), difficulty, and AI fill
- **Host privileges & automatic host transfer** if the host leaves or disconnects beyond the grace period
- **Server-synchronized countdowns** using server timestamps (`phaseEndsAt` + `serverNow`) to prevent client timer drift
- **Seamless reconnection** restoring locked choices, countdowns, and active reveal state within the grace window
- **Secret number protection** enforced on the server; revealed only during `CALCULATING` / `RESULT`
- **Live lobby leaderboard** powered by persisted player statistics
- **Google OAuth** authentication (GIS One Tap / ID token & server-side redirect flow) with HTTP-only session cookies and local-only `DEV_AUTH`
- **Atmospheric dark UI** with Framer Motion animations, reduced-motion support, procedural sound effects (with mute toggle), optional browser TTS winner announcements, and lazy-loaded route code splitting
- **Hardened backend** with HTTP & Socket.IO rate limiting, security headers, strict CORS origin validation, session regeneration on login, transactional DB updates, `/health` monitoring, and graceful shutdown

---

## Game Rules

| Round (10-round match) | Rule | Multiplier | Effect |
| --- | --- | --- | --- |
| Rounds 1–3 | **Classic** | `0.80` | Target = average of all valid choices × `0.80`. Closest player wins. |
| Rounds 4–6 | **Duplicate Penalty** | `0.80` | Identical choices are marked invalid and excluded from the average. If all choices are duplicated, everyone loses 1 point. |
| Rounds 7–9 | **Perfect Target** | `0.80` | Matching the exact rounded target awards a **Perfect Hit**. |
| Final Round | **King's Decree** | `0.70` | Always triggers on the last round (regardless of 5, 8, 10, or 12 rounds). |

**Scoring & tie-breaking**
1. Invalid choices (duplicates during *Duplicate Penalty* or expired/missing submissions) cannot win.
2. On *Perfect Target* rounds, an exact match to the rounded target takes priority.
3. Otherwise, the lowest absolute distance to the target wins.
4. Remaining ties break deterministically by **lower numeric choice**, then **seat/player ID**.
5. Winning players keep their score; all other active players lose **1 point**.
6. Reaching **−10** eliminates a player immediately.

---

## AI Opponents

Empty seats (when AI Fill is enabled) are staffed server-side by three distinct personalities that obey the exact same validation, timer, and scoring rules as human players:

- **Rational** — Iterated best-response model adapting to previous round averages and difficulty depth.
- **Chaotic** — Unpredictable swings mixed with occasional extremes, previous winners, or self-history jitter.
- **Mirror** — Tracks recent human choices and predicts the next target around their mean.

AI choices are computed and locked on the server with realistic delays and stay hidden until reveal.

---

## Architecture

```text
┌──────────────────────────────────────────────────────────┐
│  Browser Client (Vercel / Netlify)                       │
│  React 19 · Vite · Tailwind CSS · Zustand · Framer Motion│
└───────────────────────────┬──────────────────────────────┘
                            │ HTTPS REST (Auth & Leaderboard)
                            │ WSS / Socket.IO (Real-Time Game)
                            ▼
┌──────────────────────────────────────────────────────────┐
│  Persistent Node.js Server (Render / Railway / Fly / VPS)│
│  Express 5 · Socket.IO · Server-Authoritative Engine     │
│  Rate Limiting · Sessions · Matchmaker · AI Controller   │
└───────────────────────────┬──────────────────────────────┘
                            │ Prisma ORM
                            ▼
┌──────────────────────────────────────────────────────────┐
│  PostgreSQL (Managed / Docker Compose)                   │
│  Users · Games · GamePlayers (Transactional Stats)       │
└──────────────────────────────────────────────────────────┘
```

> **Important:** Socket.IO requires a **persistent** Node.js process. Deploy the **frontend only** to Vercel or Netlify, and deploy the **backend** to Render, Railway, Fly.io, or a VPS.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 7, Tailwind CSS 4, Framer Motion, Zustand, React Router 7, Socket.IO Client, Lucide Icons |
| **Backend** | Node.js 20+, Express 5, TypeScript, Socket.IO 4, `express-session`, `cookie-parser`, `cors`, `google-auth-library` |
| **Database** | PostgreSQL 16+, Prisma ORM 6 |
| **Shared** | `@kod/shared` TypeScript package (event contracts, snapshot types, game constants) |
| **Testing** | Vitest (unit/room/matchmaking tests) + `tsx` end-to-end Socket.IO smoke suite |

---

## Project Structure

```text
king-of-diamonds/
├── client/                  # React + Vite frontend (Vercel / Netlify)
│   ├── src/
│   │   ├── components/      # Reusable UI, overlays, slider, numpad, leaderboard
│   │   ├── hooks/           # Auth bootstrap & server-synced countdown hook
│   │   ├── pages/           # Lazy-loaded route pages (Intro → Arena)
│   │   ├── services/        # REST client, Socket.IO wrapper, sound & TTS
│   │   └── stores/          # Zustand application & room state store
│   ├── .env.example         # Public client env template
│   ├── vercel.json          # Vercel frontend SPA & security headers config
│   └── vite.config.ts       # Manual chunk splitting & dev proxy config
├── server/                  # Persistent Express + Socket.IO server
│   ├── src/
│   │   ├── ai/              # Rational, Chaotic, and Mirror AI personalities
│   │   ├── auth/            # Google OAuth (ID token + redirect) & sessions
│   │   ├── config/          # Environment parsing & production validation
│   │   ├── database/        # Prisma client & transactional user/game queries
│   │   ├── game/            # Pure server-authoritative game rules engine
│   │   ├── matchmaking/     # Public queue & room promotion logic
│   │   ├── middleware/      # Sliding-window HTTP & Socket rate limiter
│   │   ├── rooms/           # Room lifecycle, timers, reconnects & manager
│   │   ├── websocket/       # Authenticated Socket.IO event handlers
│   │   └── __tests__/       # Vitest test suites (engine, room, matchmaking)
│   └── .env.example         # Private backend env template
├── shared/                  # Shared TS types & constants (@kod/shared)
├── prisma/
│   └── schema.prisma        # User, Game, and GamePlayer models
├── scripts/
│   ├── cookie-jar.mts       # Cookie jar helper for Node smoke tests
│   └── smoke.mts            # Live HTTP + multi-socket E2E smoke test suite
├── Dockerfile               # Single-container full-stack production build
├── .dockerignore            # Docker build context exclusions
├── .nvmrc / .node-version   # Pinned Node.js 22 LTS for hosts & local dev
├── docker-compose.yml       # Local PostgreSQL 16 service
├── vercel.json              # Vercel root frontend deploy config (default root ".")
├── netlify.toml             # Netlify frontend build, redirects & headers
├── railway.json             # Railway backend build & healthcheck config
├── render.yaml              # Render backend blueprint
├── .env.example             # Root local development env template
└── package.json             # npm workspaces root
```

---

## Getting Started (Local Development)

### Prerequisites

- **Node.js** `>=20` (`20.19+` or `22 LTS` recommended for Vite 7)
- **npm** `>=10`
- **Docker** (recommended for local PostgreSQL) or a local PostgreSQL 16 instance
- **Google Cloud OAuth 2.0 Web Client** credentials (optional locally when using `DEV_AUTH=true`)

### 1. Install Dependencies

```bash
git clone https://github.com/uchitkamdar88/king-of-diamonds.git
cd king-of-diamonds
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
cp client/.env.example client/.env
```

For quick local multiplayer testing without Google OAuth, set `DEV_AUTH="true"` in `.env`. (It is automatically forced off when `NODE_ENV=production`.)

### 3. Start PostgreSQL & Sync Schema

```bash
docker compose up -d
npx prisma db push
npx prisma generate
```

> **Note:** In development, if PostgreSQL is not running, the server falls back to an in-memory user/game store so you can test multiplayer immediately (stats will not persist across restarts). In **production**, PostgreSQL is strictly required and the server refuses to start without it.

### 4. Start Development Servers

```bash
npm run dev
```

| Service | URL |
| --- | --- |
| Frontend (Vite) | `http://localhost:5173` |
| Backend API & Socket.IO | `http://localhost:3001` |
| Health Check | `http://localhost:3001/health` |

---

## Environment Variables

Templates are provided at [.env.example](.env.example), [client/.env.example](client/.env.example), and [server/.env.example](server/.env.example). **Never commit `.env` files or expose private variables (`GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `DATABASE_URL`) to the frontend.**

### Backend (Private)

| Variable | Required in Prod | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | Yes | `development` | Must be `production` on deployed server |
| `PORT` | No | `3001` | HTTP / WebSocket listening port |
| `DATABASE_URL` | Yes | — | PostgreSQL connection string |
| `GOOGLE_CLIENT_ID` | Yes | — | Google OAuth 2.0 Web Client ID |
| `GOOGLE_CLIENT_SECRET` | Yes | — | Google OAuth 2.0 Web Client Secret |
| `SESSION_SECRET` | Yes | — | Cookie signing secret (minimum 32 random chars in prod) |
| `CLIENT_URL` | Yes | `http://localhost:5173` | Allowed frontend origin(s) for CORS & OAuth redirect (comma-separated supported; HTTPS required in prod) |
| `SERVER_URL` | Yes | `http://localhost:3001` | Public backend URL for OAuth callback (HTTPS required in prod) |
| `MATCHMAKING_TIMEOUT_MS` | No | `20000` | Wait time before AI fills matchmaking seats |
| `CHOICE_TIME_MS` | No | `15000` | Round choice window (capped lower on Hard/Extreme) |
| `RECONNECT_GRACE_MS` | No | `30000` | Grace window before disconnected players are eliminated |
| `CALCULATION_DURATION_MS` | No | `8000` | Reveal & calculation sequence duration |
| `RESULT_DURATION_MS` | No | `5000` | Winner announcement display duration |
| `ELIMINATION_DURATION_MS` | No | `4500` | Elimination overlay display duration |
| `COUNTDOWN_MS` | No | `3000` | Pre-round countdown duration |
| `DEV_AUTH` | No | `false` | Local test login only (forced off in production) |

Generate a secure `SESSION_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Frontend (Public — Vite)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_SERVER_URL` | Yes (prod) | Deployed persistent backend origin (e.g., `https://your-api.onrender.com`, no trailing slash) |
| `VITE_GOOGLE_CLIENT_ID` | Yes | Public Google OAuth Web Client ID (must match server `GOOGLE_CLIENT_ID`) |

---

## Google OAuth Setup

1. Go to [Google Cloud Console → APIs & Services → Credentials](https://console.cloud.google.com/apis/credentials).
2. Create an **OAuth 2.0 Client ID** of type **Web application**.
3. Add **Authorized JavaScript origins**:
   - `http://localhost:5173`
   - `https://YOUR-FRONTEND-DOMAIN` (Vercel / Netlify URL)
4. Add **Authorized redirect URIs** (pointing to the **backend** server):
   - `http://localhost:3001/auth/google/callback`
   - `https://YOUR-BACKEND-DOMAIN/auth/google/callback`
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the backend, and only `VITE_GOOGLE_CLIENT_ID` on the frontend.

---

## API & Real-Time Events

### REST Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Health check (`ok`, `db`, `rooms`, `players`, `uptimeSec`); returns `503` if DB is down in production |
| `GET` | `/auth/config` | Public auth feature flags (`googleConfigured`, `devAuth`) |
| `GET` | `/auth/me` | Current authenticated user profile (`401` if unauthenticated) |
| `POST` | `/auth/google` | Verify Google GIS ID token & establish session |
| `GET` | `/auth/google` | Start server-side OAuth redirect flow |
| `GET` | `/auth/google/callback` | Complete OAuth callback & redirect to `CLIENT_URL/auth/callback` |
| `POST` | `/auth/logout` | Destroy session & clear cookie |
| `POST` | `/auth/dev` | Local dev login (disabled in production) |
| `GET` | `/api/leaderboard` | Top 20 players sorted by wins and games played |

### Socket.IO Events

- **Client → Server:** `room:create`, `room:join`, `room:leave`, `player:ready`, `game:start`, `game:rematch`, `choice:submit`, `matchmaking:join`, `matchmaking:cancel`, `player:reconnect`
- **Server → Client:** `session:user`, `room:update`, `room:error`, `game:countdown`, `choice:locked`, `round:allLocked`, `round:calculating`, `round:result`, `round:elimination`, `round:complete`, `game:over`, `player:disconnect`, `player:reconnect`, `matchmaking:status`, `error:notice`

---

## Testing & Quality Assurance

### NPM Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Build shared package, then run shared watcher, API, and Vite client |
| `npm run build` | Production build for `shared`, `server`, and `client` |
| `npm test` | Run Vitest unit & room/matchmaking suites |
| `npm run smoke` | Run live end-to-end HTTP + multi-socket smoke tests (requires running dev server with `DEV_AUTH=true`) |
| `npm run db:generate` | Regenerate Prisma Client |
| `npm run db:push` | Push Prisma schema to PostgreSQL |
| `npm run db:migrate` | Create and apply Prisma migrations (dev) |
| `npm run db:studio` | Open Prisma Studio |

### Automated Coverage

- **Unit tests (`npm test` — 28 tests):** average/target math, *Classic* / *Duplicate Penalty* / *Perfect Target* / *King's Decree* rules across 5/8/10/12 rounds, all-duplicate rounds, deterministic tie-breaking, scoring & `-10` eliminations, AI bounds across all personalities & difficulties, reconnect grace windows, host transfer, non-host start blocking, secret choice protection, duplicate/invalid submission rejection, idempotent `finishGame`, and matchmaking behavior.
- **Smoke tests (`npm run smoke` — 32 checks):** `/health`, auth session lifecycle, distinct identities, room creation & joining, invalid room code rejection, countdown sync, secret choice protection, server-authored winners, and build artifact checks.

---

## Security & Reliability

- **Secret choice isolation:** Public snapshots never include opponent choices or distances prior to `CALCULATING`.
- **Session hardening:** HTTP-only cookies, `sameSite=none; secure=true` over HTTPS in production, and `req.session.regenerate()` on login to prevent session fixation.
- **Production fail-fast:** Server refuses to start in production if `SESSION_SECRET` is weak/default, `DATABASE_URL` or Google credentials are missing, origins use HTTP instead of HTTPS, or PostgreSQL is unreachable.
- **Rate limiting:** Sliding-window limits on auth/API routes and Socket.IO actions (`room:join`, `room:create`, `choice:submit`, `matchmaking:join`).
- **Security headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and production HSTS.
- **Input validation:** Strict runtime validation on room settings, room codes (`^[A-Z0-9]{5}$`), choice integers (`0–100`), and `maxHttpBufferSize: 16KB`.
- **Data integrity:** Transactional updates (`prisma.$transaction`) for game completion records and player stat updates, plus graceful `SIGTERM`/`SIGINT` shutdown.

---

## Deployment

### 1. Database (PostgreSQL)

Provision a managed PostgreSQL instance (e.g., Neon, Supabase, Railway Postgres, or Render Postgres), copy its `DATABASE_URL`, and apply the schema:

```bash
npx prisma db push
# or after generating migrations:
npx prisma migrate deploy
```

### 2. Backend → Render (or Railway)

Both [render.yaml](render.yaml) and [railway.json](railway.json) are configured for direct Git deployment of a **single persistent Node.js instance** (includes `--include=dev` so TypeScript builds even with `NODE_ENV=production`, and runs `npx prisma db push --skip-generate` automatically on startup):

- **Build command:** `npm install --include=dev && npx prisma generate && npm run build -w shared && npm run build -w server`
- **Start command:** `npx prisma db push --skip-generate && npm run start -w server`
- **Health check path:** `/health`
- **Required env vars:** `NODE_ENV=production`, `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `CLIENT_URL`, `SERVER_URL`, `DEV_AUTH=false`

### 3. Frontend → Vercel

Works straight from Git with **either** default Root Directory `.` (uses root [vercel.json](vercel.json)) **or** Root Directory `client` (uses [client/vercel.json](client/vercel.json)) — both include SPA rewrites, security headers, and immutable asset caching:

- **Default Root Directory (`.`):**
  - Install: `npm install --include=dev`
  - Build: `npm run build -w shared && npm run build -w client`
  - Output: `client/dist`
- **Env vars:** `VITE_SERVER_URL=https://YOUR-BACKEND-DOMAIN`, `VITE_GOOGLE_CLIENT_ID=...`

### 4. Frontend → Netlify

Uses root [netlify.toml](netlify.toml) directly from Git (Node 22, SPA fallback redirects, security headers, and immutable asset caching):

- **Base Directory:** `.`
- **Build Command:** `npm run build -w shared && npm run build -w client`
- **Publish Directory:** `client/dist`
- **Env vars:** `VITE_SERVER_URL=https://YOUR-BACKEND-DOMAIN`, `VITE_GOOGLE_CLIENT_ID=...`

### 5. Single-Container Option → Docker (Render / Railway / Fly.io / VPS)

To deploy **both** the React frontend and persistent Express + Socket.IO server together on **one HTTPS domain** (eliminating cross-site cookie restrictions), use the included [Dockerfile](Dockerfile):

```bash
docker build --build-arg VITE_GOOGLE_CLIENT_ID=YOUR_CLIENT_ID -t king-of-diamonds .
docker run -p 3001:3001 --env-file server/.env king-of-diamonds
```

Set `CLIENT_URL` and `SERVER_URL` to the same HTTPS URL (e.g., `https://your-app.railway.app`) and leave `VITE_SERVER_URL=""` for same-origin requests.

---

## Known Limitations & Scaling

- **Single-instance in-memory rooms & sessions:** Active rooms and Express sessions live in memory. Run **one persistent backend instance** initially. Horizontal scaling requires adding a Redis session store and `@socket.io/redis-adapter`.
- **Cross-site cookies:** Production uses `sameSite=none; secure=true` between separate frontend/backend domains. Some browsers restrict third-party cookies unless both services share a parent domain (e.g., `app.yourdomain.com` and `api.yourdomain.com`).
- **Node version:** Local builds work on Node `20.18.0`, though Vite 7 recommends Node `20.19+` or `22 LTS`.
- **Server restarts:** Completed games and player stats are persisted to PostgreSQL; active in-memory matches end if the server process restarts.

---

## Credits

Original UI, architecture, and implementation by **Uchit Kamdar**.

Inspired by the *King of Diamonds* game concept from *Alice in Borderland*. No copyrighted assets, footage, logos, or characters are used.
