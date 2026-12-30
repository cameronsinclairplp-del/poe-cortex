// The solver off the page's own thread, so the page never freezes. Events go back in batches.

import type { SolveEvent } from "../stream/events.ts";
import { solve, type SolveRequest } from "./solve.ts";

export type WorkerReply = { events: SolveEvent[] } | { crash: string };

const post = (reply: WorkerReply): void => (self as unknown as { postMessage: (m: WorkerReply) => void }).postMessage(reply);

self.onmessage = ({ data }: MessageEvent<SolveRequest>): void => {
  let events: SolveEvent[] = [];
  let sent = performance.now();
  const flush = (): void => {
    if (events.length > 0) post({ events });
    events = [];
    sent = performance.now();
  };
  try {
    solve(data, (e) => {
      events.push(e);
      // The answer never waits for a batch to fill.
      if (e.kind === "answer" || performance.now() - sent > 30) flush();
    });
    flush();
  } catch (e) {
    flush();
    post({ crash: e instanceof Error ? e.message : String(e) });
  }
};
