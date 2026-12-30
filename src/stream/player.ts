// Two readings of one stream. `now` is everything the solver has said, so the answer shows the
// moment it exists. `show` follows a playhead, stretched so the solve can be watched.

import { signal, type ReadonlySignal } from "@preact/signals";
import type { SolveEvent } from "./events.ts";
import { applyEvent, emptyView, type View } from "./view.ts";

export const PLAYBACK_MIN_MS = 4_000;
export const PLAYBACK_MAX_MS = 10_000;
/** How much slower than real the show runs, before the 4 to 10 second limits. */
const STRETCH = 2.4;

export interface StreamListener {
  /** `live` is false when the event was skipped past, so nothing should flash for it. */
  event(e: SolveEvent, live: boolean): void;
  reset(): void;
}

export class Player {
  readonly #events: SolveEvent[] = [];
  readonly #listeners = new Set<StreamListener>();
  readonly #now = signal<View>(emptyView());
  readonly #show = signal<View>(emptyView());
  readonly #playing = signal(false);
  #cursor = 0;
  /** Playhead, in the stream's own milliseconds. */
  #head = 0;
  /** Playback time spent, in screen milliseconds. */
  #spent = 0;

  get now(): ReadonlySignal<View> {
    return this.#now;
  }
  get show(): ReadonlySignal<View> {
    return this.#show;
  }
  get playing(): ReadonlySignal<boolean> {
    return this.#playing;
  }

  push(e: SolveEvent): void {
    if (e.kind === "start" && this.#events.length > 0) this.clear();
    this.#events.push(e);
    this.#now.value = applyEvent(this.#now.value, e);
    if (this.#cursor < this.#events.length) this.#playing.value = true;
  }

  clear(): void {
    this.#events.length = 0;
    this.#now.value = emptyView();
    this.#rewind();
    this.#playing.value = false;
  }

  /** Joining part-way: the listener is told everything the show has already passed. */
  subscribe(l: StreamListener): () => void {
    this.#listeners.add(l);
    for (let i = 0; i < this.#cursor; i++) l.event(this.#events[i]!, false);
    return () => this.#listeners.delete(l);
  }

  tick(ms: number): void {
    if (!this.#playing.value) return;
    const last = this.#events.at(-1);
    if (!last) return;
    // Never run past what has arrived: a slow solve holds the show, it does not skip it. Time spent
    // holding is not playback, so it does not make the rest hurry.
    const rate = this.#rate(last);
    const step = Math.min(last.t - this.#head, ms * rate);
    // Land on the end exactly. Added up in fractions, a short frame can stop just shy of it for good.
    this.#head = last.t - this.#head - step < 1e-3 ? last.t : this.#head + step;
    this.#spent += rate > 0 ? step / rate : 0;
    this.#advance(this.#head, true);
  }

  skip(): void {
    this.#advance(Infinity, false);
  }

  replay(): void {
    if (this.#events.length === 0) return;
    this.#rewind();
    this.#playing.value = true;
  }

  /** Stream milliseconds per screen millisecond. */
  #rate(last: SolveEvent): number {
    if (last.kind !== "done" && last.kind !== "error") return 1 / STRETCH;
    const length = Math.min(PLAYBACK_MAX_MS, Math.max(PLAYBACK_MIN_MS, last.t * STRETCH));
    const left = Math.max(16, length - this.#spent + 16);
    return Math.max(0, last.t - this.#head) / left;
  }

  #advance(to: number, live: boolean): void {
    let view = this.#show.value;
    const from = this.#cursor;
    while (this.#cursor < this.#events.length && this.#events[this.#cursor]!.t <= to) {
      const e = this.#events[this.#cursor++]!;
      view = applyEvent(view, e);
      for (const l of this.#listeners) l.event(e, live);
    }
    if (this.#cursor !== from) this.#show.value = view;
    const last = this.#events.at(-1);
    if (this.#cursor === this.#events.length && (last?.kind === "done" || last?.kind === "error")) this.#playing.value = false;
  }

  #rewind(): void {
    this.#cursor = 0;
    this.#head = 0;
    this.#spent = 0;
    this.#show.value = emptyView();
    for (const l of this.#listeners) l.reset();
  }
}
