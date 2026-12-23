import { memo } from "react";
import { motion } from "framer-motion";

const PARTICLES = Array.from({ length: 12 }, (_, i) => ({
  id: i,
  left: `${(i * 19) % 100}%`,
  top: `${(i * 29) % 100}%`,
  duration: 3.5 + (i % 4),
  delay: i * 0.18,
}));

export const ArenaBackground = memo(function ArenaBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-slate-950" />
      <div className="absolute inset-0 grid-bg opacity-40" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,45,85,0.18),transparent_35%),radial-gradient(circle_at_80%_30%,rgba(61,231,255,0.12),transparent_40%),radial-gradient(circle_at_50%_80%,rgba(139,92,246,0.12),transparent_45%)]" />
      <div className="noise absolute inset-0" />
      <div className="scanlines absolute inset-0" />
      {PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          className="absolute h-1 w-1 rounded-full bg-cyan-200/60"
          style={{ left: p.left, top: p.top }}
          animate={{ opacity: [0.15, 0.8, 0.15], y: [0, -10, 0] }}
          transition={{ duration: p.duration, repeat: Infinity, delay: p.delay }}
        />
      ))}
    </div>
  );
});
