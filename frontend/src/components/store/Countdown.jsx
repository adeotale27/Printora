import { useEffect, useState } from "react";

const parts = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
};

// Only rendered when a real campaign end date exists.
export const Countdown = ({ endsAt, dark = false }) => {
  const [left, setLeft] = useState(new Date(endsAt) - Date.now());
  useEffect(() => {
    const t = setInterval(() => setLeft(new Date(endsAt) - Date.now()), 1000);
    return () => clearInterval(t);
  }, [endsAt]);
  if (!endsAt || left <= 0) return null;
  const [d, h, m, s] = parts(left);
  return (
    <div className="flex gap-2" data-testid="sale-countdown-timer" aria-label="Time left in sale">
      {[[d, "days"], [h, "hrs"], [m, "min"], [s, "sec"]].map(([v, l]) => (
        <div key={l} className={`min-w-[60px] rounded-md px-3 py-2 text-center ${dark ? "bg-white/10" : "bg-cream"}`}>
          <p className="font-display text-2xl font-semibold tabular-nums">{String(v).padStart(2, "0")}</p>
          <p className="text-[10px] uppercase tracking-widest opacity-60">{l}</p>
        </div>
      ))}
    </div>
  );
};
