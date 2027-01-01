// Fossils in the solver: which mixes it offers, and what they do to an answer.

import { describe, expect, it } from "vitest";
import { ORBS } from "../../src/engine/currency.ts";
import { canShare, fossilsFor, RESONATORS, resonatorFor } from "../../src/engine/fossil.ts";
import { findBase } from "../../src/engine/pool.ts";
import type { Target } from "../../src/engine/types.ts";
import { buildGraph } from "../../src/solver/graph.ts";
import { MAX_FOSSILS, Model, SPARE_BASE, type ModelInput } from "../../src/solver/model.ts";
import { solve, type SolveRequest } from "../../src/solver/solve.ts";
import { Words } from "../../src/solver/words.ts";
import type { SolveEvent } from "../../src/stream/events.ts";
import { loadPoolFileFor } from "../helpers/data.ts";

const file = loadPoolFileFor("Astral Plate");
const base = findBase(file, "Astral Plate");
const target: Target = [
  { group: "IncreasedLife", side: "prefix", minTier: 4 },
  { group: "FireResistance", side: "suffix", minTier: 4 },
  { group: "ColdResistance", side: "suffix", minTier: 4 },
];

const mixes = (more: Partial<ModelInput> = {}) => {
  const model = new Model({ file, base, ilvl: 73, target, ...more });
  const g = buildGraph(model, [model.fresh]);
  return { model, g, kinds: g.kinds.filter((k) => k.kind === "fossil") };
};
const names = (more?: Partial<ModelInput>): string[] => mixes(more).kinds.map((k) => k.variants[0]!.id);

describe("which mixes are offered", () => {
  it("offers every size, one resonator each, and no pair that cannot share", () => {
    const { kinds } = mixes();
    const sizes = new Set<number>();
    for (const k of kinds) {
      const { id, uses } = k.variants[0]!;
      const mix = id.split(" + ").map((n) => fossilsFor(file).find((f) => f.name === n)!);
      sizes.add(mix.length);
      expect(uses).toEqual({ ...Object.fromEntries(mix.map((f) => [f.name, 1])), [resonatorFor(mix.length)]: 1 });
      for (const a of mix) for (const b of mix) if (a !== b) expect(canShare(a, b), id).toBe(true);
    }
    expect([...sizes].sort()).toEqual(Array.from({ length: MAX_FOSSILS }, (_, i) => i + 1));
  });

  it("finds the ones a player would name for life and resistances", () => {
    expect(names()).toContain("Pristine Fossil");
    expect(names()).toContain("Pristine Fossil + Prismatic Fossil");
  });

  it("leaves out a fossil or a resonator that is switched off, and all of them with the method off", () => {
    expect(names({ off: ["Prismatic Fossil"] }).filter((n) => n.includes("Prismatic"))).toEqual([]);
    expect(names({ off: ["Potent Chaotic Resonator"] }).filter((n) => n.split("+").length === 2)).toEqual([]);
    expect(names({ methodsOff: ["fossil"] })).toEqual([]);
  });

  it("always looks at what is in the stash", () => {
    const poor = "Corroded Fossil";
    const all = names();
    expect(all).not.toContain(poor);
    expect(names({ fossilsHeld: [poor] })).toEqual(expect.arrayContaining([...all, poor]));
  });

  it("only works from a rare", () => {
    const { model, g, kinds } = mixes();
    for (let i = 0; i < g.codes.length; i++) {
      for (let a = g.actFrom[i]!; a < g.actFrom[i + 1]!; a++) if (kinds.includes(g.kinds[g.actMove[a]!]!)) expect(model.rarity(g.codes[i]!)).toBe(2);
    }
  });

  it("says what to do in words", () => {
    const { model, kinds } = mixes();
    const words = new Words(file, model);
    const say = (id: string) => {
      const k = kinds.find((x) => x.variants[0]!.id === id)!;
      return words.move(k, k.variants[0]!);
    };
    expect(say("Pristine Fossil")).toBe("Use a Primitive Chaotic Resonator with a Pristine Fossil");
    expect(say("Pristine Fossil + Prismatic Fossil")).toBe("Use a Potent Chaotic Resonator with Pristine and Prismatic Fossils");
  });
});

describe("what they do to an answer", () => {
  const run = (more: Partial<SolveRequest>): Extract<SolveEvent, { kind: "answer" }>["answer"] => {
    const events: SolveEvent[] = [];
    solve({ file, baseId: base.id, ilvl: 73, target, weights: {}, patience: "normal", seed: 3, crafts: 4_000, ...more }, (e) => events.push(e), () => 0);
    return events.filter((e) => e.kind === "answer").at(-1)!.answer;
  };
  // A count for everything, so a chance is always given.
  const none = Object.fromEntries([...Object.values(ORBS), ...RESONATORS, ...fossilsFor(file).map((f) => f.name), ...file.essences.map((e) => e.name), SPARE_BASE].map((n) => [n, 0]));
  const orbs = { ...none, [ORBS.alchemy]: 4, [ORBS.chaos]: 20, [ORBS.scouring]: 2 };

  it("a stash with fossils in it does better than the same stash without", () => {
    const without = run({ stash: orbs }).chance!;
    const with6 = run({ stash: { ...orbs, "Pristine Fossil": 12, "Prismatic Fossil": 12, "Potent Chaotic Resonator": 12 } }).chance!;
    process.stdout.write(`plate on 20 chaos: ${(without * 100).toFixed(1)}%, with 12 Pristine and Prismatic pairs ${(with6 * 100).toFixed(1)}%\n`);
    expect(with6).toBeGreaterThan(without * 1.3);
  });

  it("fossils with no resonator to put them in are no help", () => {
    const bare = run({ stash: orbs }).chance!;
    expect(bare).toBeGreaterThan(0);
    expect(run({ stash: { ...orbs, "Pristine Fossil": 12, "Prismatic Fossil": 12 } }).chance).toBeCloseTo(bare, 2);
  });
});

describe("which fossils to look for", () => {
  it("names the best of each size, each better than the last and than a chaos orb", () => {
    const found = new Model({ file, base, ilvl: 73, target }).bestFossils()!;
    process.stdout.write(`life and two resistances at level 73: chaos ${(found.chaos * 100).toFixed(3)}%, ${found.best.map((b) => `${b.fossils.join(" + ")} ${(b.hit * 100).toFixed(3)}%`).join(", ")}\n`);
    let last = found.chaos;
    found.best.forEach((b) => {
      expect(b.hit).toBeGreaterThan(last);
      last = b.hit;
    });
    // The same number the odds table gives, so the page and the solve cannot disagree.
    const { g, kinds } = mixes();
    const k = g.kinds.indexOf(kinds.find((x) => x.variants[0]!.id === found.best[0]!.fossils.join(" + "))!);
    const t = g.tables[g.actTable[g.actMove.indexOf(k)]!]!;
    let hit = 0;
    t.to.forEach((to, i) => (hit += g.finished[to] ? t.chance[i]! : 0));
    expect(found.best[0]!.hit).toBeCloseTo(hit, 12);
  });

  it("tells the page, with a source for every fossil and resonator", () => {
    const events: SolveEvent[] = [];
    solve({ file, baseId: base.id, ilvl: 73, target, weights: {}, patience: "normal", seed: 3, crafts: 500 }, (e) => events.push(e), () => 0);
    const e = events.find((x) => x.kind === "fossils")!;
    expect(e.best.length).toBeGreaterThan(0);
    for (const b of e.best) {
      expect(b.sources.map((x) => x.name)).toEqual([...b.fossils, b.resonator]);
      for (const x of b.sources) expect(x.source?.cite, x.name).toMatch(/^https:\/\/poedb\.tw\/us\//);
    }
    const quiet: SolveEvent[] = [];
    solve({ file, baseId: base.id, ilvl: 73, target, weights: {}, patience: "normal", seed: 3, crafts: 500, methodsOff: ["fossil"] }, (x) => quiet.push(x), () => 0);
    expect(quiet.some((x) => x.kind === "fossils")).toBe(false);
  });
});
