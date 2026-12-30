import { describe, expect, it } from "vitest";
import { packState, unpackState, type SolveEvent } from "../../src/stream/events.ts";
import { Player, PLAYBACK_MAX_MS, PLAYBACK_MIN_MS } from "../../src/stream/player.ts";
import { SAMPLE_ODDS, SAMPLE_STASH, sampleStream } from "../../src/stream/sample.ts";
import { applyEvent, emptyView, foldEvents } from "../../src/stream/view.ts";
import { buildPool, essenceForBase, findBase } from "../../src/engine/pool.ts";
import { estimate } from "../../src/engine/roll.ts";
import type { Target } from "../../src/engine/types.ts";
import { loadPoolFileFor } from "../helpers/data.ts";

const events = sampleStream({ seed: 7 });
const of = <K extends SolveEvent["kind"]>(kind: K) => events.filter((e): e is Extract<SolveEvent, { kind: K }> => e.kind === kind);

describe("item state code", () => {
  it("survives a round trip", () => {
    const s = { missing: 3, junkPrefixes: 2, junkSuffixes: 1, rarity: 2, lock: 1 } as const;
    expect(unpackState(packState(s))).toEqual(s);
  });
});

describe("sample stream", () => {
  it("is the same for the same seed and different for another", () => {
    expect(sampleStream({ seed: 7 })).toEqual(events);
    expect(sampleStream({ seed: 8 })).not.toEqual(events);
  });

  it("runs forward in time, starts with start and ends with done", () => {
    for (let i = 1; i < events.length; i++) expect(events[i]!.t).toBeGreaterThanOrEqual(events[i - 1]!.t);
    expect(events[0]!.kind).toBe("start");
    expect(events.at(-1)!.kind).toBe("done");
  });

  it("gives the answer before the simulated crafts, the critic and the reviewer finish", () => {
    const answer = of("answer")[0]!.t;
    expect(answer).toBeLessThan(of("simulate")[0]!.t + 1);
    expect(answer).toBeLessThan(of("critic").at(-1)!.t);
    expect(answer).toBeLessThan(of("check").at(-1)!.t);
  });

  it("only names states it has counted", () => {
    const n = of("states").reduce((s, e) => s + e.codes.length, 0);
    for (const e of of("sweep")) for (const id of e.changed) expect(id).toBeLessThan(n);
    for (const e of of("simulate")) for (const p of e.paths) for (const id of p.states) expect(id).toBeLessThan(n);
  });

  it("uses odds the real engine gives for this craft", () => {
    const file = loadPoolFileFor("Astral Plate");
    const base = findBase(file, "Astral Plate");
    const poolInfo = buildPool(file, base, 86);
    const target: Target = [
      { group: "IncreasedLife", side: "prefix", minTier: 2 },
      { group: "FireResistance", side: "suffix", minTier: 4 },
      { group: "ColdResistance", side: "suffix", minTier: 4 },
    ];
    const greed = estimate({ poolInfo, target, forcedIds: [essenceForBase(file, "Deafening Essence of Greed", base)], sims: 400_000, seed: 7 });
    const chaos = estimate({ poolInfo, target, sims: 400_000, seed: 7 });
    expect(Math.abs(greed.p - SAMPLE_ODDS.greed)).toBeLessThan(greed.ci95 * 2);
    expect(Math.abs(chaos.p - SAMPLE_ODDS.chaos)).toBeLessThan(chaos.ci95 * 2);
  });

  it("states a chance that its own simulated crafts and the closed form both give", () => {
    const view = foldEvents(events);
    const exact = 1 - (1 - SAMPLE_ODDS.greed) ** SAMPLE_STASH.greed * (1 - SAMPLE_ODDS.chaos) ** SAMPLE_STASH.chaos;
    expect(view.answer!.chance).toBeCloseTo(exact, 6);
    expect(view.crafts.finished / view.crafts.done).toBeCloseTo(exact, 1);
    expect(view.crafts.done).toBe(20_000);
  });
});

describe("view", () => {
  it("starts empty, with every crew member idle", () => {
    const v = emptyView();
    expect(v.phase).toBe("empty");
    expect(Object.values(v.crew).every((c) => c.status === "idle")).toBe(true);
  });

  it("does not change the view it was given", () => {
    const v = emptyView();
    const copy = structuredClone(v);
    applyEvent(v, events[0]!);
    expect(v).toEqual(copy);
  });

  it("builds crew lines from the numbers in the events", () => {
    const v = foldEvents(events);
    const last = of("sweep").filter((e) => e.role === "boss").at(-1)!;
    expect(v.sweep).toBe(last.sweep);
    expect(v.change).toBe(last.change);
    expect(v.crew.boss.line).toContain(v.states.toLocaleString("en-AU"));
    expect(v.crew.simulators.line).toContain("20,000");
  });

  it("tags the answer as checking until the reviewer and critic are done", () => {
    const i = events.findIndex((e) => e.kind === "answer");
    expect(foldEvents(events.slice(0, i + 1)).checking).toBe(true);
    expect(foldEvents(events).checking).toBe(false);
  });

  it("flags the reviewer when a check did not pass", () => {
    expect(foldEvents(events).crew.reviewer.status).toBe("flagged");
    expect(foldEvents(events).checks.some((c) => c.result !== "passed")).toBe(true);
  });

  it("keeps only the newest crafts on the tape", () => {
    expect(foldEvents(events).tape.length).toBeLessThanOrEqual(200);
  });

  it("shows an error and stops", () => {
    const v = applyEvent(foldEvents(events.slice(0, 5)), { kind: "error", t: 99, message: "The target is too wide" });
    expect(v.phase).toBe("error");
    expect(v.error).toBe("The target is too wide");
  });
});

describe("a solve that stops", () => {
  it("leaves nobody working", () => {
    const cut = events.findIndex((e) => e.kind === "sweep") + 1;
    const v = foldEvents([...events.slice(0, cut), { kind: "error", t: events[cut]!.t, message: "Too many states" }]);
    expect(v.error).toBe("Too many states");
    expect(Object.values(v.crew).filter((m) => m.status === "working")).toEqual([]);
    expect(v.crew.boss.line).toBe("Stopped");
  });
});

describe("player", () => {
  const load = (): Player => {
    const p = new Player();
    for (const e of events) p.push(e);
    return p;
  };

  it("knows the answer at once, before any playback", () => {
    const p = load();
    expect(p.now.value.answer).not.toBeNull();
    expect(p.show.value.answer).toBeNull();
  });

  it("plays the whole show in 4 to 10 seconds and lands on the same view", () => {
    const p = load();
    let ms = 0;
    while (p.playing.value && ms < 60_000) { p.tick(16); ms += 16; }
    expect(ms).toBeGreaterThanOrEqual(PLAYBACK_MIN_MS);
    expect(ms).toBeLessThanOrEqual(PLAYBACK_MAX_MS + 32);
    expect(p.show.value).toEqual(p.now.value);
  });

  it.each([1000 / 60, 1000 / 144, 1000 / 240])("reaches the end when a frame takes %f ms", (frame) => {
    const p = load();
    let ms = 0;
    while (p.playing.value && ms < 2 * PLAYBACK_MAX_MS) { p.tick(frame); ms += frame; }
    expect(p.playing.value).toBe(false);
    expect(p.show.value.phase).toBe("settled");
    expect(ms).toBeLessThanOrEqual(PLAYBACK_MAX_MS + 50);
  });

  it("skips to the end without showing the steps as live, and replays from the start", () => {
    const p = load();
    const seen: boolean[] = [];
    p.subscribe({ event: (_e, live) => seen.push(live), reset: () => (seen.length = 0) });
    p.skip();
    expect(p.playing.value).toBe(false);
    expect(seen.length).toBe(events.length);
    expect(seen.every((live) => !live)).toBe(true);
    p.replay();
    expect(seen.length).toBe(0);
    expect(p.playing.value).toBe(true);
    expect(p.show.value.phase).toBe("empty");
  });

  it("does not jump ahead of events that have not arrived", () => {
    const p = new Player();
    p.push(events[0]!);
    p.push(events[1]!);
    for (let i = 0; i < 500; i++) p.tick(16);
    expect(p.playing.value).toBe(true);
    for (const e of events.slice(2)) p.push(e);
    p.tick(16);
    expect(p.show.value.answer).toBeNull();
  });

  /** What the show says after every frame, for a solve that took the times given. */
  const showOf = (list: SolveEvent[]): string[] => {
    const p = new Player();
    for (const e of list) p.push(e);
    const seen: string[] = [];
    while (p.playing.value && seen.length < 2_000) { p.tick(16); seen.push(JSON.stringify([p.show.value.phase, p.show.value.states, p.show.value.sweep, p.show.value.crafts, p.show.value.crew])); }
    return seen;
  };

  it("is the same show whether the computer was quick or slow", () => {
    const slow = events.map((e, i) => ({ ...e, t: e.t * 9 + i * 3 }));
    expect(showOf(slow)).toEqual(showOf(events));
  });

  it("gives the simulated crafts time to be seen when they all arrive at once", () => {
    const end = events.at(-1)!.t;
    const burst = events.map((e) => (e.kind === "simulate" ? { ...e, t: end } : e));
    const done = showOf(burst).map((x) => (JSON.parse(x) as [string, number, number, { done: number }])[3].done);
    expect(new Set(done).size).toBeGreaterThan(20);
  });

  it("does not leap when a solve longer than the show ends", () => {
    const p = new Player();
    // Half of it arrives, the show catches up and waits a minute, then the rest arrives at once.
    const half = events.findIndex((e) => e.kind === "simulate");
    for (const e of events.slice(0, half)) p.push(e);
    for (let ms = 0; ms < 60_000; ms += 16) p.tick(16);
    for (const e of events.slice(half)) p.push(e);
    let ms = 0;
    while (p.playing.value && ms < 60_000) { p.tick(16); ms += 16; }
    expect(ms).toBeGreaterThan(1_500);
    expect(ms).toBeLessThanOrEqual(PLAYBACK_MAX_MS + 32);
  });
});
