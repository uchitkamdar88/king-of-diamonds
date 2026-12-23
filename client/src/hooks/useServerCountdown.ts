import { useEffect, useState } from "react";
import { useAppStore } from "../stores/appStore";

export function useServerCountdown() {
  const endsAt = useAppStore((s) => s.countdownEndsAt);
  const offset = useAppStore((s) => s.serverOffset);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!endsAt) {
      setSeconds(0);
      return;
    }
    let id = 0;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((endsAt - (Date.now() + offset)) / 1000));
      setSeconds((prev) => (prev === remaining ? prev : remaining));
      if (remaining <= 0 && id) {
        window.clearInterval(id);
        id = 0;
      }
    };
    tick();
    if (endsAt > Date.now() + offset) {
      id = window.setInterval(tick, 200);
    }
    return () => {
      if (id) window.clearInterval(id);
    };
  }, [endsAt, offset]);

  return seconds;
}
