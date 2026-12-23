import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
dotenv.config({ path: path.join(root, ".env") });
dotenv.config({ path: path.join(process.cwd(), ".env") });

function num(name: string, fallback: number, min = 0): number {
  const v = process.env[name];
  if (!v) return fallback;
  const n = Number(v);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

function stripTrailingSlash(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

const rawClientUrl = process.env.CLIENT_URL ?? "http://localhost:5173";
const allowedOrigins = rawClientUrl
  .split(",")
  .map(stripTrailingSlash)
  .filter(Boolean);
const primaryClientUrl = allowedOrigins[0] ?? "http://localhost:5173";

export const config = {
  port: num("PORT", 3001, 1),
  clientUrl: primaryClientUrl,
  allowedOrigins,
  serverUrl: stripTrailingSlash(process.env.SERVER_URL ?? "http://localhost:3001"),
  databaseUrl: (process.env.DATABASE_URL ?? "").trim(),
  googleClientId: (process.env.GOOGLE_CLIENT_ID ?? "").trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET ?? "").trim(),
  sessionSecret: process.env.SESSION_SECRET ?? "dev-only-change-me",
  matchmakingTimeoutMs: num("MATCHMAKING_TIMEOUT_MS", 20_000, 1_000),
  choiceTimeMs: num("CHOICE_TIME_MS", 15_000, 3_000),
  reconnectGraceMs: num("RECONNECT_GRACE_MS", 30_000, 5_000),
  calculationDurationMs: num("CALCULATION_DURATION_MS", 8_000, 1_000),
  eliminationDurationMs: num("ELIMINATION_DURATION_MS", 4_500, 500),
  resultDurationMs: num("RESULT_DURATION_MS", 5_000, 500),
  countdownMs: num("COUNTDOWN_MS", 3_000, 1_000),
  devAuth: process.env.DEV_AUTH === "true" && process.env.NODE_ENV !== "production",
  isProduction: process.env.NODE_ENV === "production",
};

export function productionConfigErrors(): string[] {
  if (!config.isProduction) return [];
  const errors: string[] = [];
  if (
    config.sessionSecret.length < 32 ||
    /dev-only-change-me|change-me/i.test(config.sessionSecret)
  ) {
    errors.push("SESSION_SECRET must be a strong random string of at least 32 characters in production.");
  }
  if (!config.databaseUrl) errors.push("DATABASE_URL is required in production.");
  if (!config.googleClientId || !config.googleClientSecret) {
    errors.push("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required in production.");
  }
  if (
    config.allowedOrigins.length === 0 ||
    config.allowedOrigins.some((o) => !o.startsWith("https://"))
  ) {
    errors.push("CLIENT_URL origins must use HTTPS in production.");
  }
  if (!config.serverUrl.startsWith("https://")) {
    errors.push("SERVER_URL must use HTTPS in production.");
  }
  if (config.devAuth) errors.push("DEV_AUTH must be disabled in production.");
  return errors;
}
