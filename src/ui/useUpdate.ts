import { useEffect, useState } from "preact/hooks";
import { registerSW } from "virtual:pwa-register";

/** A page left open looks for a new build this often: prices are rebuilt each week. */
const LOOK_MS = 6 * 60 * 60 * 1000;

/**
 * Keeps the page for use offline. Returns null until a newer build is waiting, then what loads it.
 * It never reloads by itself: someone may be halfway through a craft.
 */
export function useUpdate(): (() => void) | null {
  const [load, setLoad] = useState<(() => void) | null>(null);
  useEffect(() => {
    let clock: ReturnType<typeof setInterval> | undefined;
    const update = registerSW({
      onNeedRefresh: () => setLoad(() => () => void update()),
      onRegisteredSW: (_url, registration) => {
        if (registration) clock = setInterval(() => navigator.onLine && void registration.update().catch(() => undefined), LOOK_MS);
      },
    });
    return () => clearInterval(clock);
  }, []);
  return load;
}
