import { useEffect, useMemo, useState } from "preact/hooks";
import { startSolve } from "../solver/client.ts";
import type { SolveRequest } from "../solver/solve.ts";
import { Player } from "../stream/player.ts";
import type { SolveStatus } from "./parts/frame.tsx";

/** Solves whatever it is given, again each time that changes. null clears the screen. */
export function useSolve(req: SolveRequest | null): { player: Player; status: SolveStatus } {
  const player = useMemo(() => new Player(), []);
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    player.clear();
    setSeconds(0);
    if (!req) return;
    const began = performance.now();
    const clock = setInterval(() => setSeconds((performance.now() - began) / 1000), 100);
    const stop = startSolve(req, (events) => {
      for (const e of events) player.push(e);
      const last = events.at(-1)?.kind;
      if (last === "done" || last === "error") clearInterval(clock);
    });
    return () => {
      clearInterval(clock);
      stop();
    };
  }, [player, req]);

  const now = player.now.value;
  if (!req) return { player, status: { kind: "idle" } };
  if (now.phase === "error") return { player, status: { kind: "error" } };
  return { player, status: now.realMs !== null ? { kind: "solved", seconds: now.realMs / 1000 } : { kind: "solving", seconds } };
}
