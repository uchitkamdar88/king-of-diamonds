import type { User } from "@prisma/client";
import { config } from "../config/env.js";
import { prisma } from "./prisma.js";

const memory = new Map<string, User>();
let dbAvailable: boolean | null = null;
let dbCheckedAt = 0;
const DB_RECHECK_MS = 30_000;

export function isDatabaseConnected(): boolean {
  return dbAvailable === true;
}

export async function checkDatabase(force = false): Promise<boolean> {
  const now = Date.now();
  if (!force && dbAvailable != null && (dbAvailable || now - dbCheckedAt < DB_RECHECK_MS)) {
    return dbAvailable;
  }
  dbCheckedAt = now;
  try {
    await prisma.$queryRaw`SELECT 1`;
    if (dbAvailable === false) {
      console.log("[kod] PostgreSQL connection restored.");
    }
    dbAvailable = true;
  } catch {
    if (dbAvailable !== false) {
      console.warn(
        config.isProduction
          ? "[kod] PostgreSQL unavailable in production."
          : "[kod] PostgreSQL unavailable — using in-memory user/game store (stats will not persist).",
      );
    }
    dbAvailable = false;
  }
  return dbAvailable;
}

function memUser(data: Partial<User> & { googleId: string; name: string; email: string }): User {
  const existing = [...memory.values()].find((u) => u.googleId === data.googleId || u.email === data.email);
  if (existing) {
    const updated: User = {
      ...existing,
      name: data.name,
      email: data.email,
      avatar: data.avatar ?? existing.avatar,
      lastLoginAt: new Date(),
    };
    memory.set(updated.id, updated);
    return updated;
  }
  const user: User = {
    id: `mem_${data.googleId}`,
    googleId: data.googleId,
    name: data.name,
    email: data.email,
    avatar: data.avatar ?? null,
    createdAt: new Date(),
    lastLoginAt: new Date(),
    gamesPlayed: 0,
    gamesWon: 0,
    totalWins: 0,
    totalLosses: 0,
    bestScore: null,
  };
  memory.set(user.id, user);
  return user;
}

export async function findUserById(id: string): Promise<User | null> {
  if (await checkDatabase()) {
    try {
      return await prisma.user.findUnique({ where: { id } });
    } catch (err) {
      console.error("[kod] findUserById error", err);
      dbAvailable = false;
      dbCheckedAt = Date.now();
      if (config.isProduction) throw err;
    }
  }
  if (config.isProduction) return null;
  return memory.get(id) ?? null;
}

export async function upsertGoogleIdentity(payload: {
  googleId: string;
  name: string;
  email: string;
  avatar: string | null;
}): Promise<User> {
  if (await checkDatabase()) {
    try {
      return await prisma.user.upsert({
        where: { googleId: payload.googleId },
        update: {
          name: payload.name,
          email: payload.email,
          avatar: payload.avatar,
          lastLoginAt: new Date(),
        },
        create: {
          googleId: payload.googleId,
          name: payload.name,
          email: payload.email,
          avatar: payload.avatar,
        },
      });
    } catch (err) {
      console.error("[kod] upsertGoogleIdentity error", err);
      if (config.isProduction) throw err;
      dbAvailable = false;
      dbCheckedAt = Date.now();
      return memUser(payload);
    }
  }
  if (config.isProduction) {
    throw new Error("Database unavailable.");
  }
  return memUser(payload);
}

export async function applyGameStats(input: {
  userId: string;
  score: number;
  isWin: boolean;
}): Promise<void> {
  if (await checkDatabase()) {
    try {
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
          where: { id: input.userId },
          select: { id: true, bestScore: true },
        });
        if (!user) return;
        const best = user.bestScore == null ? input.score : Math.max(user.bestScore, input.score);
        await tx.user.update({
          where: { id: input.userId },
          data: {
            gamesPlayed: { increment: 1 },
            gamesWon: { increment: input.isWin ? 1 : 0 },
            totalWins: { increment: input.isWin ? 1 : 0 },
            totalLosses: { increment: input.isWin ? 0 : 1 },
            bestScore: best,
          },
        });
      });
    } catch (err) {
      console.error("[kod] applyGameStats error", err);
    }
    return;
  }
  if (config.isProduction) return;
  const user = memory.get(input.userId);
  if (!user) return;
  user.gamesPlayed += 1;
  if (input.isWin) {
    user.gamesWon += 1;
    user.totalWins += 1;
  } else {
    user.totalLosses += 1;
  }
  user.bestScore = user.bestScore == null ? input.score : Math.max(user.bestScore, input.score);
  memory.set(user.id, user);
}

export async function listLeaderboard(take = 20) {
  const safeTake = Math.min(Math.max(1, Math.floor(take)), 100);
  if (await checkDatabase()) {
    try {
      return await prisma.user.findMany({
        select: {
          id: true,
          name: true,
          avatar: true,
          gamesPlayed: true,
          gamesWon: true,
          bestScore: true,
        },
        orderBy: [{ gamesWon: "desc" }, { gamesPlayed: "desc" }],
        take: safeTake,
      });
    } catch (err) {
      console.error("[kod] listLeaderboard error", err);
      if (config.isProduction) throw err;
    }
  }
  if (config.isProduction) {
    throw new Error("Database unavailable.");
  }
  return [...memory.values()]
    .sort((a, b) => b.gamesWon - a.gamesWon || b.gamesPlayed - a.gamesPlayed)
    .slice(0, safeTake)
    .map((u) => ({
      id: u.id,
      name: u.name,
      avatar: u.avatar,
      gamesPlayed: u.gamesPlayed,
      gamesWon: u.gamesWon,
      bestScore: u.bestScore,
    }));
}

export async function createGameRecord(roomId: string) {
  if (!(await checkDatabase())) return null;
  try {
    return await prisma.game.create({ data: { roomId, status: "IN_PROGRESS" } });
  } catch (err) {
    console.error("[kod] createGameRecord error", err);
    return null;
  }
}

export async function completeGameRecord(input: {
  gameId: string;
  winnerId: string | null;
  placements: Array<{
    userId: string | null;
    displayName: string;
    isAI: boolean;
    finalScore: number;
    placement: number;
  }>;
}) {
  if (!(await checkDatabase())) return;
  try {
    await prisma.$transaction([
      prisma.game.update({
        where: { id: input.gameId },
        data: {
          endedAt: new Date(),
          status: "COMPLETED",
          winnerId: input.winnerId,
        },
      }),
      prisma.gamePlayer.createMany({
        data: input.placements.map((row) => ({
          gameId: input.gameId,
          userId: row.userId,
          displayName: row.displayName,
          isAI: row.isAI,
          finalScore: row.finalScore,
          placement: row.placement,
        })),
      }),
    ]);
  } catch (err) {
    console.error("[kod] completeGameRecord error", err);
  }
}
