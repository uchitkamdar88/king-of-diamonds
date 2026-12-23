import { Suspense, lazy } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { NoticeToast } from "./components/NoticeToast";
import { useAuthBootstrap } from "./hooks/useAuth";
import { IntroPage } from "./pages/IntroPage";
import { useAppStore } from "./stores/appStore";

const RulesPage = lazy(() => import("./pages/RulesPage").then((m) => ({ default: m.RulesPage })));
const LoginPage = lazy(() => import("./pages/LoginPage").then((m) => ({ default: m.LoginPage })));
const AuthCallbackPage = lazy(() =>
  import("./pages/AuthCallbackPage").then((m) => ({ default: m.AuthCallbackPage })),
);
const ProfilePage = lazy(() => import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage })));
const LobbyPage = lazy(() => import("./pages/LobbyPage").then((m) => ({ default: m.LobbyPage })));
const MatchmakingPage = lazy(() =>
  import("./pages/MatchmakingPage").then((m) => ({ default: m.MatchmakingPage })),
);
const CreateRoomPage = lazy(() =>
  import("./pages/CreateRoomPage").then((m) => ({ default: m.CreateRoomPage })),
);
const JoinRoomPage = lazy(() => import("./pages/JoinRoomPage").then((m) => ({ default: m.JoinRoomPage })));
const RoomLobbyPage = lazy(() =>
  import("./pages/RoomLobbyPage").then((m) => ({ default: m.RoomLobbyPage })),
);
const ArenaPage = lazy(() => import("./pages/ArenaPage").then((m) => ({ default: m.ArenaPage })));

function LoadingFallback({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-950 font-mono text-sm text-cyan-200">
      {label}
    </div>
  );
}

export default function App() {
  useAuthBootstrap();
  const location = useLocation();
  const authLoading = useAppStore((s) => s.authLoading);

  const bootExempt =
    location.pathname === "/" ||
    location.pathname === "/rules" ||
    location.pathname === "/login" ||
    location.pathname === "/auth/callback";

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.18 }}
        >
          {authLoading && !bootExempt ? (
            <LoadingFallback label="Synchronizing session..." />
          ) : (
            <Suspense fallback={<LoadingFallback />}>
              <Routes location={location}>
                <Route path="/" element={<IntroPage />} />
                <Route path="/rules" element={<RulesPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/auth/callback" element={<AuthCallbackPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/lobby" element={<LobbyPage />} />
                <Route path="/matchmaking" element={<MatchmakingPage />} />
                <Route path="/create" element={<CreateRoomPage />} />
                <Route path="/join" element={<JoinRoomPage />} />
                <Route path="/room" element={<RoomLobbyPage />} />
                <Route path="/arena" element={<ArenaPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          )}
        </motion.div>
      </AnimatePresence>
      <NoticeToast />
    </MotionConfig>
  );
}
