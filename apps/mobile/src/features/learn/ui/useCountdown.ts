import { useEffect, useRef, useState } from 'react';

/**
 * Counts down `total` ms while `running`. Restarts whenever `resetKey` changes.
 * Calls `onExpire` once when it reaches 0. Pausing keeps the remaining time.
 */
export function useCountdown(total: number, running: boolean, resetKey: unknown, onExpire: () => void) {
  const [remaining, setRemaining] = useState(total);
  const left = useRef(total);
  const fired = useRef(false);
  const cb = useRef(onExpire);
  useEffect(() => {
    cb.current = onExpire;
  });

  useEffect(() => {
    left.current = total;
    fired.current = false;
    setRemaining(total);
  }, [resetKey, total]);

  useEffect(() => {
    if (!running) return;
    let last = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      left.current = Math.max(0, left.current - (now - last));
      last = now;
      setRemaining(left.current);
      if (left.current <= 0 && !fired.current) {
        fired.current = true;
        cb.current();
      }
    }, 100);
    return () => clearInterval(t);
  }, [running, resetKey]);

  /** ms elapsed since the (re)start */
  return { remaining, elapsed: total - remaining };
}
