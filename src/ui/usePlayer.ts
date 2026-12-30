import { useEffect } from "preact/hooks";
import type { Player } from "../stream/player.ts";
import { useReducedMotion } from "./motion.ts";

/** Runs the show. With reduced motion, or the replay switched off, there is no playback: it goes straight to the end. */
export function usePlayerClock(player: Player, skip = false): void {
  const reduced = useReducedMotion();
  const playing = player.playing.value;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      if (reduced || skip) player.skip();
      // A hidden tab gets no frames. Coming back carries on, it does not leap.
      else player.tick(Math.min(100, now - last));
      last = now;
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [player, playing, reduced, skip]);
}
