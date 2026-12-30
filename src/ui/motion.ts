import { useEffect, useRef, useState } from "preact/hooks";

const query = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

export function useReducedMotion(): boolean {
  const [reduced, set] = useState(query?.matches ?? false);
  useEffect(() => {
    const on = (): void => set(query?.matches ?? false);
    query?.addEventListener("change", on);
    return () => query?.removeEventListener("change", on);
  }, []);
  return reduced;
}

const COUNT_MS = 600;

/** Counts to the value once, from wherever the number on screen is now. */
export function useCounted(value: number | null): number | null {
  const reduced = useReducedMotion();
  const [shown, set] = useState(value);
  const live = useRef(value);
  useEffect(() => {
    if (value === null || live.current === value || reduced) {
      live.current = value;
      set(value);
      return;
    }
    const from = live.current ?? 0;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const k = Math.min(1, (now - start) / COUNT_MS);
      const v = k === 1 ? value : from + (value - from) * (1 - (1 - k) ** 3);
      live.current = v;
      set(v);
      if (k < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return shown;
}
