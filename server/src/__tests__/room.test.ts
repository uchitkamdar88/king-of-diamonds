import { describe, expect, it, vi } from "vitest";
import type { RoomSettings } from "@kod/shared";
import { Matchmaker } from "../matchmaking/matchmaker.js";
import { RoomManager } from "../rooms/manager.js";
import type { IO } from "../rooms/room.js";
import { GameRoom } from "../rooms/room.js";

const settings: RoomSettings = {
  name: "TEST TABLE",
  visibility: "PRIVATE",
  maxPlayers: 2,
  aiFill: false,
  rounds: 5,
  difficulty: "STANDARD",
};

function createIO() {
  const socketOps = { emit: vi.fn(), socketsJoin: vi.fn(), socketsLeave: vi.fn() };
  const io = {
    to: () => socketOps,
    in: () => socketOps,
  } as unknown as IO;
  return { io, socketOps };
}

function createRoom(overrides: Partial<RoomSettings> = {}) {
  const { io, socketOps } = createIO();
  return { room: new GameRoom(io, "user-1", { ...settings, ...overrides }, "ABCDE"), socketOps };
}

describe("reconnect grace period", () => {
  it("accepts a reconnect within the grace period", () => {
    const { room } = createRoom();
    room.addHuman({ userId: "user-1", name: "Player", avatar: null, socketId: "socket-1" });
    room.status = "IN_GAME";
    room.markDisconnected("socket-1");

    expect(room.tryReconnect("user-1", "socket-2")).toBe(true);
    expect(room.findByUserId("user-1")?.connected).toBe(true);
    expect(room.findByUserId("user-1")?.socketId).toBe("socket-2");
    room.destroy();
  });

  it("rejects an expired reconnect during an active game", () => {
    const { room } = createRoom();
    room.addHuman({ userId: "user-1", name: "Player", avatar: null, socketId: "socket-1" });
    room.status = "IN_GAME";
    room.markDisconnected("socket-1");
    const player = room.findByUserId("user-1");
    if (!player) throw new Error("test player was not created");
    player.reconnectUntil = Date.now() - 1;

    expect(room.tryReconnect("user-1", "socket-2")).toBe(false);
    expect(player.connected).toBe(false);
    expect(player.socketId).toBeNull();
    room.destroy();
  });

  it("rejects an expired active-game room join", () => {
    const { room } = createRoom();
    room.addHuman({ userId: "user-1", name: "Player", avatar: null, socketId: "socket-1" });
    room.status = "IN_GAME";
    room.markDisconnected("socket-1");
    const player = room.findByUserId("user-1");
    if (!player) throw new Error("test player was not created");
    player.reconnectUntil = Date.now() - 1;

    expect(
      room.addHuman({ userId: "user-1", name: "Player", avatar: null, socketId: "socket-2" }),
    ).toEqual({ error: "Reconnect window expired." });
    room.destroy();
  });
});

describe("room authority and secret choices", () => {
  it("transfers host when the host leaves the lobby", () => {
    const { room } = createRoom();
    room.addHuman({ userId: "user-1", name: "Host", avatar: null, socketId: "s1" });
    room.addHuman({ userId: "user-2", name: "Guest", avatar: null, socketId: "s2" });

    room.removePlayer("user-1");
    expect(room.findByUserId("user-2")?.isHost).toBe(true);
    expect(room.hostUserId).toBe("user-2");
    room.destroy();
  });

  it("prevents non-host from starting the game", () => {
    const { room } = createRoom();
    room.addHuman({ userId: "user-1", name: "Host", avatar: null, socketId: "s1" });
    room.addHuman({ userId: "user-2", name: "Guest", avatar: null, socketId: "s2" });
    room.setReady("user-2", true);

    expect(room.canStart("user-2")).toEqual({ ok: false, error: "Only the host can start." });
    expect(room.canStart("user-1")).toEqual({ ok: true });
    room.destroy();
  });

  it("never exposes another player's secret choice during CHOOSING", () => {
    const { room } = createRoom();
    room.addHuman({ userId: "user-1", name: "Alice", avatar: null, socketId: "s1" });
    room.addHuman({ userId: "user-2", name: "Bob", avatar: null, socketId: "s2" });
    room.status = "IN_GAME";
    room.phase = "CHOOSING";
    room.currentRound = 1;

    expect(room.submitChoice("user-1", 42)).toEqual({ ok: true });

    const bobSnap = room.snapshot("user-2");
    expect(bobSnap.yourChoice).toBeNull();
    expect(bobSnap.lastCalculation).toBeNull();
    for (const p of bobSnap.players) {
      expect("choice" in p).toBe(false);
      expect("distance" in p).toBe(false);
    }

    const aliceSnap = room.snapshot("user-1");
    expect(aliceSnap.yourChoice).toBe(42);
    expect(aliceSnap.yourLocked).toBe(true);
    room.destroy();
  });

  it("rejects duplicate, out-of-range, non-integer, and eliminated submissions", () => {
    const { room } = createRoom();
    room.addHuman({ userId: "user-1", name: "Alice", avatar: null, socketId: "s1" });
    room.addHuman({ userId: "user-2", name: "Bob", avatar: null, socketId: "s2" });
    room.status = "IN_GAME";
    room.phase = "CHOOSING";

    expect(room.submitChoice("user-1", -1).ok).toBe(false);
    expect(room.submitChoice("user-1", 101).ok).toBe(false);
    expect(room.submitChoice("user-1", 12.5).ok).toBe(false);
    expect(room.submitChoice("user-1", Number.NaN).ok).toBe(false);
    expect(room.submitChoice("user-1", 50).ok).toBe(true);
    expect(room.submitChoice("user-1", 60).ok).toBe(false);

    const bob = room.findByUserId("user-2")!;
    bob.eliminated = true;
    expect(room.submitChoice("user-2", 25).ok).toBe(false);
    room.destroy();
  });

  it("keeps finishGame idempotent so stats are not recorded twice", () => {
    const { room, socketOps } = createRoom();
    room.addHuman({ userId: "user-1", name: "Alice", avatar: null, socketId: "s1" });
    room.finishGame();
    room.finishGame();
    const gameOverCalls = socketOps.emit.mock.calls.filter(([ev]) => ev === "game:over");
    expect(gameOverCalls).toHaveLength(1);
    room.destroy();
  });
});

describe("matchmaking", () => {
  it("waits for more humans instead of immediately starting with AI fill when 2 players match", () => {
    const { io } = createIO();
    const manager = new RoomManager(io);
    const matchmaker = new Matchmaker(manager);

    matchmaker.enqueue({ userId: "u1", name: "One", avatar: null, socketId: "s1" });
    const res = matchmaker.enqueue({ userId: "u2", name: "Two", avatar: null, socketId: "s2" });
    expect(res).not.toBe("queued");
    if (res !== "queued") {
      expect(res.status).toBe("MATCHMAKING");
      expect(res.humanCount()).toBe(2);
      expect(res.players.filter((p) => p.isAI)).toHaveLength(0);
      matchmaker.clearRoomTimer(res.roomId);
      manager.destroyRoom(res);
    }
  });
});