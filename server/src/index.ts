import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import session from "express-session";
import { Server } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "@kod/shared";
import { config, productionConfigErrors } from "./config/env.js";
import {
  authConfig,
  devLogin,
  googleCredentialLogin,
  googleRedirectCallback,
  googleRedirectStart,
  logout,
  me,
} from "./auth/google.js";
import { Matchmaker } from "./matchmaking/matchmaker.js";
import { httpRateLimit } from "./middleware/rateLimit.js";
import { RoomManager } from "./rooms/manager.js";
import { registerSockets } from "./websocket/index.js";
import { prisma } from "./database/prisma.js";
import { checkDatabase, isDatabaseConnected, listLeaderboard } from "./database/users.js";

const app = express();
const server = http.createServer(app);

function corsOrigin(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
): void {
  if (!origin) {
    callback(null, true);
    return;
  }
  const normalized = origin.replace(/\/+$/, "");
  if (config.allowedOrigins.includes(normalized)) {
    callback(null, true);
    return;
  }
  callback(null, false);
}

const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
  cors: {
    origin: corsOrigin,
    credentials: true,
  },
  pingTimeout: 20000,
  pingInterval: 8000,
  maxHttpBufferSize: 16 * 1024,
});

const sessionMiddleware = session({
  name: "kod.sid",
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  proxy: config.isProduction,
  cookie: {
    httpOnly: true,
    sameSite: config.isProduction ? "none" : "lax",
    secure: config.isProduction,
    maxAge: 1000 * 60 * 60 * 24 * 14,
  },
});

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (config.isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use(
  cors({
    origin: corsOrigin,
    credentials: true,
  }),
);
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());
app.use(sessionMiddleware);

io.engine.use(sessionMiddleware);

const rooms = new RoomManager(io);
const matchmaker = new Matchmaker(rooms);
rooms.setOnRoomDestroyed((roomId) => matchmaker.clearRoomTimer(roomId));
registerSockets(io, rooms, matchmaker);

const authStrictLimit = httpRateLimit({
  max: 25,
  windowMs: 60_000,
  message: "Too many authentication attempts. Please try again in a minute.",
});
const authReadLimit = httpRateLimit({
  max: 90,
  windowMs: 60_000,
});
const apiLimit = httpRateLimit({
  max: 60,
  windowMs: 60_000,
});

app.get("/health", (_req, res) => {
  const dbConnected = isDatabaseConnected();
  const stats = rooms.stats();
  const healthy = !config.isProduction || dbConnected;
  res.status(healthy ? 200 : 503).json({
    ok: healthy,
    service: "king-of-diamonds",
    db: dbConnected ? "connected" : "fallback",
    uptimeSec: Math.round(process.uptime()),
    rooms: stats.activeRooms,
    players: stats.connectedPlayers,
  });
});

app.post("/auth/google", authStrictLimit, googleCredentialLogin);
app.get("/auth/google", authStrictLimit, googleRedirectStart);
app.get("/auth/google/callback", authStrictLimit, googleRedirectCallback);
app.get("/auth/config", authReadLimit, authConfig);
app.get("/auth/me", authReadLimit, me);
app.post("/auth/logout", authStrictLimit, logout);
app.post("/auth/dev", authStrictLimit, devLogin);

app.get("/api/leaderboard", apiLimit, async (_req, res) => {
  try {
    const users = await listLeaderboard(20);
    res.json({
      entries: users.map((u, i) => ({
        rank: i + 1,
        name: u.name,
        avatar: u.avatar,
        gamesPlayed: u.gamesPlayed,
        gamesWon: u.gamesWon,
        winRate: u.gamesPlayed === 0 ? 0 : Math.round((u.gamesWon / u.gamesPlayed) * 1000) / 10,
        bestScore: u.bestScore,
      })),
    });
  } catch {
    res.status(503).json({ error: "Leaderboard unavailable." });
  }
});

const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
app.use(express.static(clientDist));
app.get("/{*splat}", (req, res, next) => {
  if (req.path.startsWith("/auth") || req.path.startsWith("/api") || req.path.startsWith("/socket.io")) {
    next();
    return;
  }
  res.sendFile(path.join(clientDist, "index.html"), (err) => {
    if (err) next();
  });
});

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error("[server] Unhandled error:", err);
  if (!res.headersSent) {
    res.status(500).json({ error: "Internal server error." });
  }
});

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[kod] ${signal} received — shutting down gracefully...`);
  for (const room of rooms.all()) {
    matchmaker.clearRoomTimer(room.roomId);
    room.destroy();
  }
  io.close();
  server.close(async () => {
    await prisma.$disconnect().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));

void checkDatabase(true).then((ok) => {
  const configErrors = productionConfigErrors();
  if (configErrors.length || (config.isProduction && !ok)) {
    for (const error of configErrors) console.error(`[kod] ${error}`);
    if (config.isProduction && !ok) console.error("[kod] PostgreSQL is required in production.");
    process.exit(1);
  }
  server.listen(config.port, () => {
    console.log(`King of Diamonds server on ${config.serverUrl}`);
    console.log(`Allowed origins: ${config.allowedOrigins.join(", ")}`);
    console.log(`Database: ${ok ? "PostgreSQL connected" : "in-memory fallback"}`);
    if (config.isProduction) {
      console.log("[kod] Note: in-memory rooms & sessions require single-instance deployment.");
    }
  });
});
