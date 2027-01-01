// Two readings of one stream. `now` is everything the solver has said, so the answer shows the
// moment it exists. `show` follows a playhead, paced so the solve can be watched.
//
// The pace comes from what each event is, never from how long the computer took over it. So one craft
// is one show, on any computer. The real time is told beside it.

import { signal, type ReadonlySignal } from "@preact/signals";
import type { SolveEvent } from "./events.ts";
import { applyEvent, emptyView, type View } from "./view.ts";

export const PLAYBACK_MIN_MS = 4_000;
export const PLAYBACK_MAX_MS = 10_000;
/** Screen milliseconds each event holds the show for, before the 4 to 10 second limits. */
const BEAT: Readonly<Record<SolveEvent["kind"], number>> = {
  start: 200, states: 60, origin: 0, table: 120, off: 80, sweep: 140, fossils: 0, answer: 200, search: 8,
  simulate: 60, critic: 160, check: 160, needs: 120, plan: 300, error: 0, done: 0,
};
/** The most the end of a long solve is hurried, so it never flashes past. */
const HURRY = 2;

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
  /** When each event is due, in beats. */
  readonly #due: number[] = [];
  #beats = 0;
  /** Playhead, in beats. */
  #head = 0;
  /** Beats per screen millisecond once the whole solve is in. Set once, so it holds steady. */
  #pace: number | null = null;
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
    this.#due.push(this.#beats);
    this.#beats += BEAT[e.kind];
    this.#now.value = applyEvent(this.#now.value, e);
    if (this.#cursor < this.#events.length) this.#playing.value = true;
  }

  clear(): void {
    this.#events.length = 0;
    this.#due.length = 0;
    this.#beats = 0;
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
    const end = this.#due.at(-1);
    if (end === undefined) return;
    // Never run past what has arrived: a slow solve holds the show, it does not skip it. Time spent
    // holding is not playback, so it does not make the rest hurry.
    const rate = this.#rate(end);
    const step = Math.min(end - this.#head, ms * rate);
    // Land on the end exactly. Added up in fractions, a short frame can stop just shy of it for good.
    this.#head = end - this.#head - step < 1e-3 ? end : this.#head + step;
    this.#spent += step / rate;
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

  get #over(): boolean {
    const last = this.#events.at(-1)?.kind;
    return last === "done" || last === "error";
  }

  /** Beats per screen millisecond. */
  #rate(end: number): number {
    if (!this.#over) return 1;
    if (this.#pace === null) {
      const left = end - this.#head;
      const length = Math.min(PLAYBACK_MAX_MS, Math.max(PLAYBACK_MIN_MS, end));
      this.#pace = left / Math.max(1, length - this.#spent, left / HURRY);
    }
    return Math.max(1e-6, this.#pace);
  }

  #advance(to: number, live: boolean): void {
    let view = this.#show.value;
    const from = this.#cursor;
    while (this.#cursor < this.#events.length && this.#due[this.#cursor]! <= to) {
      const e = this.#events[this.#cursor++]!;
      view = applyEvent(view, e);
      for (const l of this.#listeners) l.event(e, live);
    }
    if (this.#cursor !== from) this.#show.value = view;
    if (this.#cursor === this.#events.length && this.#over) this.#playing.value = false;
  }

  #rewind(): void {
    this.#cursor = 0;
    this.#head = 0;
    this.#spent = 0;
    this.#pace = null;
    this.#show.value = emptyView();
    for (const l of this.#listeners) l.reset();
  }
}
