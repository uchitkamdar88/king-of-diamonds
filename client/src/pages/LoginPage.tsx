import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArenaBackground } from "../components/ArenaBackground";
import { GlassPanel } from "../components/GlassPanel";
import { NeonButton } from "../components/NeonButton";
import { api, authErrorMessage, type AuthConfig } from "../services/api";
import { connectSocket } from "../services/socket";
import { unlockSpeech } from "../services/voice";
import { useAppStore } from "../stores/appStore";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (res: { credential: string }) => void;
            cancel_on_tap_outside?: boolean;
          }) => void;
          renderButton: (
            el: HTMLElement,
            cfg: { theme: string; size: string; width: number; shape: string; text: string },
          ) => void;
        };
      };
    };
  }
}

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const setUser = useAppStore((s) => s.setUser);
  const setNotice = useAppStore((s) => s.setNotice);
  const user = useAppStore((s) => s.user);
  const btnRef = useRef<HTMLDivElement>(null);
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim();
  const error = params.get("error");
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const [serverIssue, setServerIssue] = useState<"unreachable" | "misconfigured" | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) navigate("/profile", { replace: true });
  }, [user, navigate]);

  useEffect(() => {
    const msg = authErrorMessage(error);
    if (msg) setNotice(msg);
  }, [error, setNotice]);

  useEffect(() => {
    let cancelled = false;
    void api
      .authConfig()
      .then((c) => {
        if (!cancelled) {
          setServerIssue(null);
          setCfg(c);
        }
      })
      .catch((e: Error & { code?: string }) => {
        if (!cancelled) {
          const isMisconfigured = e.code === "backend_misconfigured";
          setServerIssue(isMisconfigured ? "misconfigured" : "unreachable");
          setCfg({ googleConfigured: false, googleClientIdConfigured: false, devAuth: false });
          setNotice(
            isMisconfigured
              ? "Backend API is not connected (VITE_SERVER_URL is missing or invalid)."
              : "Server unavailable. Start the API and try again.",
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [setNotice]);

  useEffect(() => {
    if (!clientId || !btnRef.current || !cfg?.googleConfigured) return;

    const mountGoogleButton = () => {
      if (!window.google || !btnRef.current) return;
      btnRef.current.innerHTML = "";
      window.google.accounts.id.initialize({
        client_id: clientId,
        cancel_on_tap_outside: true,
        callback: async (res) => {
          unlockSpeech();
          setBusy(true);
          try {
            const { user } = await api.googleCredential(res.credential);
            setUser(user);
            connectSocket();
            navigate("/profile", { replace: true });
          } catch (e) {
            const err = e as Error & { code?: string };
            console.error("[auth] GIS credential login failed", err);
            setNotice(authErrorMessage(err.code ?? "google") || err.message);
          } finally {
            setBusy(false);
          }
        },
      });
      window.google.accounts.id.renderButton(btnRef.current, {
        theme: "filled_black",
        size: "large",
        width: 320,
        shape: "pill",
        text: "continue_with",
      });
    };

    if (window.google) {
      mountGoogleButton();
      return;
    }

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    const script = existing ?? document.createElement("script");
    if (!existing) {
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.defer = true;
      document.body.appendChild(script);
    }
    const onLoad = () => mountGoogleButton();
    const onError = () => setNotice("Failed to load Google Sign-In script.");
    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);
    return () => {
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };
  }, [clientId, cfg?.googleConfigured, navigate, setUser, setNotice]);

  // Redirect-based flow removed; using Google One Tap (GIS) only.

  const devLogin = async (slot: string) => {
    unlockSpeech();
    setBusy(true);
    try {
      const { user } = await api.devLogin(slot);
      setUser(user);
      connectSocket();
      navigate("/profile", { replace: true });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Dev login unavailable.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <ArenaBackground />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center px-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full">
          <GlassPanel glow="red" className="p-8 text-center">
            <p className="font-mono text-xs uppercase tracking-[0.45em] text-cyan-300">♢ King of Diamonds</p>
            <h1 className="mt-6 text-3xl font-bold tracking-wide md:text-4xl">The number is your weapon.</h1>
            <p className="mt-3 text-slate-400">Continue with Google to enter the multiplayer arena.</p>

            <div className="mt-8">
              {clientId && cfg?.googleConfigured ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.15, duration: 0.4 }}
                  className="group relative flex flex-col items-center gap-3"
                >
                  {/* Decorative label */}
                  <p className="font-mono text-[10px] uppercase tracking-[0.4em] text-slate-500">
                    Sign in to continue
                  </p>

                  {/* Glow ring wrapper */}
                  <div className="relative rounded-full p-[2px] transition-all duration-500"
                    style={{
                      background: "linear-gradient(135deg, rgba(99,102,241,0.6), rgba(236,72,153,0.6), rgba(99,102,241,0.6))",
                      boxShadow: "0 0 24px rgba(99,102,241,0.35), 0 0 48px rgba(236,72,153,0.15)",
                    }}
                  >
                    <div className="rounded-full bg-[#0d1117] px-1 py-1">
                      <div ref={btnRef} className="min-h-12" aria-label="Google One Tap sign-in" />
                    </div>
                  </div>

                  {/* Subtle shimmer hint */}
                  <p className="text-[11px] text-slate-600">
                    Secured by Google OAuth
                  </p>
                </motion.div>
              ) : cfg !== null && (!cfg.googleConfigured || !clientId) ? null : (
                /* Loading skeleton */
                <div className="flex justify-center">
                  <div className="h-12 w-64 animate-pulse rounded-full bg-white/5" />
                </div>
              )}
            </div>

            {serverIssue === "misconfigured" && (
              <p className="mt-4 font-mono text-[10px] leading-relaxed text-amber-300/90">
                Backend server is not connected. Deploy the backend (Render/Railway), then set
                VITE_SERVER_URL and VITE_GOOGLE_CLIENT_ID in Vercel and redeploy.
              </p>
            )}

            {serverIssue === "unreachable" && (
              <p className="mt-4 font-mono text-[10px] leading-relaxed text-amber-300/90">
                Could not reach the game server. Verify the backend is running and CORS allows this origin.
              </p>
            )}

            {!serverIssue && cfg && (!cfg.googleConfigured || !clientId) && (
              <p className="mt-4 font-mono text-[10px] leading-relaxed text-amber-300/90">
                {!cfg.googleConfigured
                  ? "Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then restart."
                  : "Google Sign-In is missing VITE_GOOGLE_CLIENT_ID in the frontend build. Set it and redeploy."}
              </p>
            )}

            {cfg?.devAuth && (
              <div className="mt-8 border-t border-white/10 pt-6">
                <p className="mb-3 font-mono text-[10px] uppercase tracking-[0.3em] text-slate-500">
                  Local multiplayer testing only
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <NeonButton variant="ghost" disabled={busy} onClick={() => void devLogin("1")}>
                    Dev Player 1
                  </NeonButton>
                  <NeonButton variant="ghost" disabled={busy} onClick={() => void devLogin("2")}>
                    Dev Player 2
                  </NeonButton>
                </div>
              </div>
            )}

            <p className="mt-8 font-mono text-[10px] uppercase tracking-[0.35em] text-slate-500">
              ♢ King of Diamonds — Outsmart. Outplay. Outlast.
            </p>
          </GlassPanel>
        </motion.div>
      </div>
    </div>
  );
}
