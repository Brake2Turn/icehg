import { useEffect, useState } from 'react';

/** True while a CSS media query matches. */
export function useMediaQuery(query: string): boolean {
  const get = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const [on, setOn] = useState(get);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(query);
    const fn = () => setOn(mq.matches);
    fn();
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return on;
}

export const useReducedMotion = () => useMediaQuery('(prefers-reduced-motion: reduce)');

/** Keep the screen on while `active` (§9). Re-asks when you come back to the app, since phones drop the lock. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const ask = async () => {
      try {
        const l = await navigator.wakeLock.request('screen');
        if (done) void l.release();
        else lock = l;
      } catch {
        // Not allowed right now (battery saver, not visible…). Fine.
      }
    };
    void ask();
    const back = () => document.visibilityState === 'visible' && !done && void ask();
    document.addEventListener('visibilitychange', back);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', back);
      void lock?.release();
    };
  }, [active]);
}
