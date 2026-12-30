// Milestone 6: on a real solve, everything the crew and the swarm show traces to an event, and the
// same craft gives the same show.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { findBase } from "../../src/engine/pool.ts";
import type { Target } from "../../src/engine/types.ts";
import type { PriceSnapshot } from "../../src/prices/types.ts";
import { solve } from "../../src/solver/solve.ts";
import { seedWeights } from "../../src/solver/weights.ts";
import { ROLES, unpackState, type SolveEvent } from "../../src/stream/events.ts";
import { Player, PLAYBACK_MAX_MS } from "../../src/stream/player.ts";
import { applyEvent, emptyView } from "../../src/stream/view.ts";
import { loadPoolFileFor, ROOT } from "../helpers/data.ts";

const prices = JSON.parse(readFileSync(resolve(ROOT, "public/prices/Covens.json"), "utf8")) as PriceSnapshot;
const TARGET: Target = [{ group: "IncreasedLife", side: "prefix", minTier: 3 }, { group: "FireResistance", minTier: 3 }];

/** A real solve. `pace` is how long the clock says each event took. */
function real(pace: number, seed = 7): SolveEvent[] {
  const file = loadPoolFileFor("Astral Plate");
  const base = findBase(file, "Astral Plate");
  const stash = { ...Object.fromEntries(file.essences.map((e) => [e.name, 0])), "Chaos Orb": 60, "Orb of Alchemy": 10, "Orb of Scouring": 10, "Exalted Orb": 3, "Orb of Annulment": 3, "Orb of Alteration": 100, "Orb of Transmutation": 10, "Orb of Augmentation": 20, "Regal Orb": 5, "Divine Orb": 0, "Spare base": 2, "Shrieking Essence of Anger": 10 };
  const out: SolveEvent[] = [];
  let t = 0;
  solve({ file, baseId: base.id, ilvl: 86, target: TARGET, stash, weights: seedWeights(prices, file, base, 86), patience: "normal", seed, crafts: 4_000 }, (e) => out.push(e), () => (t += pace));
  return out;
}
const events = real(1);
const of = <K extends SolveEvent["kind"]>(kind: K) => events.filter((e): e is Extract<SolveEvent, { kind: K }> => e.kind === kind);

/** Every frame of the show, and every event the swarm is told of, in order. */
function show(list: SolveEvent[]): string[] {
  const p = new Player();
  const seen: string[] = [];
  p.subscribe({ event: (e, live) => seen.push(JSON.stringify([{ ...e, t: 0 }, live])), reset: () => seen.push("reset") });
  for (const e of list) p.push(e);
  for (let ms = 0; p.playing.value && ms < 60_000; ms += 16) {
    p.tick(16);
    const { realMs, ...rest } = p.show.value;
    void realMs;
    seen.push(JSON.stringify(rest));
  }
  return seen;
}

describe("the swarm on a real solve", () => {
  const codes = of("states").flatMap((e) => [...e.codes]);

  it("has one light for each state counted, numbered in order", () => {
    let from = 0;
    for (const e of of("states")) {
      expect(e.from).toBe(from);
      expect(e.hashes.length).toBe(e.codes.length);
      from += e.codes.length;
    }
    expect(codes.some((c) => unpackState(c).missing === 0)).toBe(true);
  });

  it("only ever lights, flies through or joins up states it was told of", () => {
    const known = (id: number): boolean => Number.isInteger(id) && id >= 0 && id < codes.length;
    for (const e of of("sweep")) expect(e.changed.every(known)).toBe(true);
    expect(of("origin").every((e) => known(e.state))).toBe(true);
    const paths = of("simulate").flatMap((e) => e.paths);
    expect(paths.length).toBeGreaterThan(100);
    for (const p of paths) {
      expect(p.states.every(known)).toBe(true);
      expect(p.states[0]).toBe(of("origin")[0]!.state);
      // A spark that finishes lands in the core, and only that kind does.
      expect(unpackState(codes[p.states.at(-1)!]!).missing === 0).toBe(p.ranOut === null);
    }
    const plan = of("plan")[0]!;
    expect(plan.route.every(known)).toBe(true);
    expect(plan.best.length).toBe(codes.length);
    expect(Math.max(...plan.best)).toBeLessThan(plan.moves.length);
  });
});

describe("the crew on a real solve", () => {
  it("never shows a number that is not in the events so far", () => {
    let v = emptyView();
    const said = new Set<string>();
    const add = (n: number): void => {
      // A count, a share in whole points or to two places, or a multiple to one place.
      for (const x of [n.toLocaleString("en-AU"), Math.round(n * 100).toLocaleString("en-AU"), (n * 100).toFixed(1), (n * 100).toFixed(2), n.toFixed(1), Math.round(n).toLocaleString("en-AU")]) said.add(x);
    };
    const chances: number[] = [];
    let states = 0;
    let passed = 0;
    let checks = 0;
    let rivals = 0;
    for (const e of events) {
      const walk = (x: unknown): void => {
        if (typeof x === "number") add(x);
        else if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === "object" && !ArrayBuffer.isView(x)) Object.values(x).forEach(walk);
        else if (typeof x === "string") for (const m of x.match(/\d[\d,.]*\d|\d/g) ?? []) said.add(m);
      };
      walk({ ...e, t: null });
      if (e.kind === "states") add((states += e.codes.length));
      if (e.kind === "simulate") add(e.finished / e.done);
      if (e.kind === "answer" && e.answer.chance !== null) chances.push(e.answer.chance);
      if (e.kind === "critic") {
        if (!e.best) add(++rivals);
        for (const c of chances) add(Math.max(0, c - (e.chance ?? 0)));
      }
      if (e.kind === "check") {
        add(++checks);
        if (e.result === "passed") passed++;
        add(passed);
        add(checks - passed);
      }
      if (e.kind === "needs") for (let k = 0; k <= e.needs.length; k++) add(k);
      v = applyEvent(v, e);
      for (const r of ROLES) for (const m of v.crew[r].line.match(/\d[\d,.]*\d|\d/g) ?? []) expect(said, `${r}: ${v.crew[r].line}`).toContain(m);
    }
    for (const r of ROLES) expect(v.crew[r].line, r).not.toBe("");
    expect(ROLES.filter((r) => v.crew[r].status === "working")).toEqual([]);
  });
});

describe("the show", () => {
  it("is the same for the same craft and seed, however long the solve took", () => {
    expect(show(real(37))).toEqual(show(events));
  }, 240_000);

  it("fits its time, and gives the crafts a good part of it", () => {
    const p = new Player();
    for (const e of events) p.push(e);
    let ms = 0;
    let flying = 0;
    while (p.playing.value && ms < 60_000) {
      p.tick(16);
      ms += 16;
      if (p.show.value.phase === "simulating") flying += 16;
    }
    expect(ms).toBeLessThanOrEqual(PLAYBACK_MAX_MS + 32);
    expect(flying).toBeGreaterThan(1_500);
    expect(p.show.value).toEqual(p.now.value);
  });
});
