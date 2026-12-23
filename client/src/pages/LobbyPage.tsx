import { motion } from "framer-motion";
import { DoorOpen, Plus, Trophy, Zap } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { ArenaBackground } from "../components/ArenaBackground";
import { ConnectionIndicator } from "../components/ConnectionIndicator";
import { GlassPanel } from "../components/GlassPanel";
import { NeonButton } from "../components/NeonButton";
import { useRequireAuth } from "../hooks/useAuth";
import { api } from "../services/api";
import { gameApi } from "../services/socket";
import { useAppStore } from "../stores/appStore";

type LeaderboardEntry = {
  rank: number;
  name: string;
  avatar: string | null;
  gamesPlayed: number;
  gamesWon: number;
  winRate: number;
  bestScore: number | null;
};

export function LobbyPage() {
  const { user, authLoading } = useRequireAuth();
  const navigate = useNavigate();
  const setNotice = useAppStore((s) => s.setNotice);
  const room = useAppStore((s) => s.room);
  const [matching, setMatching] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[] | null>(null);

  useEffect(() => {
    if (room && (room.status === "COUNTDOWN" || room.status === "IN_GAME" || room.status === "GAME_OVER")) {
      navigate("/arena", { replace: true });
    } else if (room && room.status === "LOBBY") {
      navigate("/room", { replace: true });
    }
  }, [room?.status, navigate]);

  useEffect(() => {
    let cancelled = false;
    api
      .leaderboard()
      .then((res) => {
        if (!cancelled) setLeaderboard(res.entries.slice(0, 5));
      })
      .catch(() => {
        /* leaderboard is optional */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (authLoading || !user) return null;

  const playNow = async () => {
    setMatching(true);
    try {
      const res = await gameApi.joinMatchmaking();
      if (!res.ok) {
        setNotice(res.error ?? "Could not start matchmaking.");
        return;
      }
      navigate("/matchmaking");
    } catch {
      setNotice("Could not start matchmaking.");
    } finally {
      setMatching(false);
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <ArenaBackground />
      <div className="relative z-10 mx-auto max-w-4xl px-4 py-8">
        <div className="mb-6 flex items-center justify-between gap-3">
          <button
            type="button"
            className="focus-ring flex items-center gap-3 rounded-xl border border-white/10 bg-black/30 px-3 py-2"
            onClick={() => navigate("/profile")}
          >
            {user.avatar ? (
              <img src={user.avatar} alt="" className="h-9 w-9 rounded-lg object-cover" />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800">{user.name[0]}</div>
            )}
            <span className="font-medium">{user.name}</span>
          </button>
          <ConnectionIndicator />
        </div>

        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}>
          <p className="font-mono text-xs uppercase tracking-[0.4em] text-cyan-300">King of Diamonds</p>
          <h1 className="mt-2 text-4xl font-bold tracking-wide md:text-5xl">Ready to play?</h1>
          <p className="mt-3 max-w-xl text-slate-400">
            Match publicly, host a private table, or join with a room code — Smash-Karts style lobby flow.
          </p>
        </motion.div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          <LobbyCard
            icon={<Zap className="text-rose-300" />}
            title="Play Now"
            desc="Find opponents. AI fills empty seats after timeout."
            action={matching ? "Joining..." : "Matchmake"}
            disabled={matching}
            onClick={() => void playNow()}
            glow="red"
          />
          <LobbyCard
            icon={<Plus className="text-cyan-300" />}
            title="Create Room"
            desc="Set rules, get a code, invite friends."
            action="Create"
            onClick={() => navigate("/create")}
            glow="blue"
          />
          <LobbyCard
            icon={<DoorOpen className="text-violet-300" />}
            title="Join Room"
            desc="Enter a five-character room code."
            action="Join"
            onClick={() => navigate("/join")}
            glow="violet"
          />
        </div>

        {leaderboard && leaderboard.length > 0 && (
          <GlassPanel glow="none" className="mt-8 p-5">
            <div className="mb-3 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.3em] text-amber-300">
              <Trophy size={14} />
              Top Players
            </div>
            <div className="space-y-1.5 font-mono text-xs">
              {leaderboard.map((entry) => (
                <div
                  key={`${entry.rank}-${entry.name}`}
                  className="flex items-center justify-between rounded-lg border border-white/5 bg-black/25 px-3 py-2"
                >
                  <span className="w-8 text-slate-500">#{entry.rank}</span>
                  <span className="flex-1 truncate text-slate-200">{entry.name}</span>
                  <span className="text-cyan-300">{entry.gamesWon}W</span>
                  <span className="ml-3 w-12 text-right text-slate-400">{entry.winRate}%</span>
                </div>
              ))}
            </div>
          </GlassPanel>
        )}
      </div>
    </div>
  );
}

function LobbyCard({
  icon,
  title,
  desc,
  action,
  onClick,
  glow,
  disabled,
}: {
  icon: ReactNode;
  title: string;
  desc: string;
  action: string;
  onClick: () => void;
  glow: "red" | "blue" | "violet";
  disabled?: boolean;
}) {
  return (
    <GlassPanel glow={glow} className="flex flex-col p-6">
      <div className="mb-4">{icon}</div>
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mt-2 flex-1 text-sm text-slate-400">{desc}</p>
      <div className="mt-6">
        <NeonButton
          full
          disabled={disabled}
          variant={glow === "red" ? "primary" : glow === "blue" ? "secondary" : "ghost"}
          onClick={onClick}
        >
          {action}
        </NeonButton>
      </div>
    </GlassPanel>
  );
}
