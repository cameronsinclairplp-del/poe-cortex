// Starts a solve in a worker and hands its events to the page.

import type { SolveEvent } from "../stream/events.ts";
import type { SolveRequest } from "./solve.ts";
import type { WorkerReply } from "./worker.ts";

/** Runs one craft. Call the result to stop it. */
export function startSolve(req: SolveRequest, onEvents: (events: SolveEvent[]) => void): () => void {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const broke = (why: string): void => {
    worker.terminate();
    onEvents([{ t: 0, kind: "error", message: `The solver stopped: ${why}` }]);
  };
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>): void => {
    if ("crash" in data) return broke(data.crash);
    onEvents(data.events);
    const last = data.events.at(-1)?.kind;
    if (last === "done" || last === "error") worker.terminate();
  };
  worker.onerror = (e): void => broke(e.message || "it could not start");
  worker.postMessage(req);
  return () => worker.terminate();
}
