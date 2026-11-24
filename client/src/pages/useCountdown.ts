// The resend countdown of the passcode step (row 6b; D10: 60 s). Its own
// file keeps Passcode.tsx under D99's 150 code lines (audit 2026-11-22).
import { useEffect, useState } from 'react';

/** Seconds left until a deadline, redrawn each second. A deadline, not a
 * counter: a late timer cannot make it drift. */
export function useCountdown() {
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= until) setUntil(null); // done: the effect clears the timer
    }, 1000);
    return () => clearInterval(timer);
  }, [until]);
  const start = (seconds: number) => {
    const t = Date.now();
    setNow(t);
    setUntil(t + seconds * 1000);
  };
  const left = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  return { left, start };
}
