# Production Dockerfile — serves BOTH the built React client and the persistent
# Express + Socket.IO server from a single container (Render / Railway / Fly.io / VPS).
# Avoids cross-site cookie issues when deployed as a single HTTPS service.

FROM node:22-slim AS builder
WORKDIR /app

# OpenSSL is required by Prisma query engine
RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Copy workspace manifests first for better layer caching
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
COPY client/package.json ./client/
COPY prisma ./prisma/

RUN npm ci --include=dev

# Copy source code
COPY shared ./shared/
COPY server ./server/
COPY client ./client/

# Optional build-time public Vite env vars (never pass secrets here!)
ARG VITE_SERVER_URL=""
ARG VITE_GOOGLE_CLIENT_ID=""
ENV VITE_SERVER_URL=${VITE_SERVER_URL}
ENV VITE_GOOGLE_CLIENT_ID=${VITE_GOOGLE_CLIENT_ID}

RUN npx prisma generate \
  && npm run build -w shared \
  && npm run build -w server \
  && npm run build -w client

FROM node:22-slim AS runner
WORKDIR /app

RUN apt-get update -y && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV PORT=3001

COPY --from=builder /app/package.json /app/package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/shared/package.json ./shared/
COPY --from=builder /app/shared/dist ./shared/dist
COPY --from=builder /app/server/package.json ./server/
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["sh", "-c", "npx prisma db push --skip-generate && npm run start -w server"]
