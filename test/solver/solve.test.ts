// The milestone 4 checks (BRIEF.md section 15): the Step C tests, less selling and alternative
// targets; the simulated average against the solved value; and a timed body armour solve.

import { describe, expect, it } from "vitest";
import * as real from "../../src/engine/craft.ts";
import { ORBS } from "../../src/engine/currency.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import { makeRng } from "../../src/engine/rng.ts";
import type { Target } from "../../src/engine/types.ts";
import { buildGraph, type Graph } from "../../src/solver/graph.ts";
import { Model, SPARE_BASE } from "../../src/solver/model.ts";
import { solveGraph, type Costs, type Solution } from "../../src/solver/policy.ts";
import { rollout } from "../../src/solver/rollout.ts";
import { loadPoolFileFor } from "../helpers/data.ts";
import { perform } from "../helpers/perform.ts";

const GREED = "Deafening Essence of Greed";

/** Everything costs 1 unless named. Infinity switches it off. */
const costs = (named: Record<string, number>, click = 0.1, rest = 1): Costs => ({ of: (n) => named[n] ?? rest, click });
const only = (named: Record<string, number>, click = 0.1): Costs => costs(named, click, Infinity);

function graphFor(baseName: string, ilvl: number, target: Target): { model: Model; graph: Graph; wb: real.Workbench } {
  const file = loadPoolFileFor(baseName);
  const base = findBase(file, baseName);
  const model = new Model({ file, base, ilvl, target });
  return { model, graph: buildGraph(model, [model.fresh]), wb: { file, base, ilvl, pool: buildPool(file, base, ilvl) } };
}

const LIFE_FIRE_COLD: Target = [
  { group: "IncreasedLife", side: "prefix", minTier: 2 },
  { group: "FireResistance", side: "suffix", minTier: 4 },
  { group: "ColdResistance", side: "suffix", minTier: 4 },
];

const plate = graphFor("Astral Plate", 86, LIFE_FIRE_COLD);
const at = (s: Solution, g: Graph, code: number): number => s.value[g.index.get(code)!]!;
const best = (s: Solution, g: Graph, code: number) => s.moveOf(g.index.get(code)!);

describe("against sums done by hand", () => {
  it("prices an essence-only craft at one essence over its chance", () => {
    const s = solveGraph(plate.graph, only({ [GREED]: 7 }, 0));
    // 1.706% is the engine's own figure from 400,000 rolls, checked in test/stream.
    expect(7 / at(s, plate.graph, plate.model.fresh)).toBeGreaterThan(0.01706 * 0.97);
    expect(7 / at(s, plate.graph, plate.model.fresh)).toBeLessThan(0.01706 * 1.03);
    expect(best(s, plate.graph, plate.model.fresh)!.move.kind).toBe("essence");
  });

  it("adds the cost of a click to every step", () => {
    const free = at(solveGraph(plate.graph, only({ [GREED]: 7 }, 0)), plate.graph, plate.model.fresh);
    const paid = at(solveGraph(plate.graph, only({ [GREED]: 7 }, 0.7)), plate.graph, plate.model.fresh);
    expect(paid / free).toBeCloseTo(7.7 / 7, 6);
  });

  it("goes for the cheaper of essence and chaos when the weights flip", () => {
    const kinds = (w: Record<string, number>) => {
      const s = solveGraph(plate.graph, only(w));
      const rare = [...plate.graph.codes].find((c) => plate.model.rarity(c) === 2 && plate.model.missing(c) === 3)!;
      return best(s, plate.graph, rare)!.move.kind;
    };
    expect(kinds({ [GREED]: 1, [ORBS.chaos]: 1, [ORBS.alchemy]: 1 })).toBe("essence");
    expect(kinds({ [GREED]: 100, [ORBS.chaos]: 1, [ORBS.alchemy]: 1 })).toBe("chaos");
  });

  it("says a state cannot be finished when nothing left can finish it", () => {
    const s = solveGraph(plate.graph, only({ [ORBS.transmutation]: 1, [ORBS.alteration]: 1, [SPARE_BASE]: 1 }));
    expect(at(s, plate.graph, plate.model.fresh)).toBe(Infinity);
    expect(best(s, plate.graph, plate.model.fresh)).toBeNull();
  });
});

describe("a mod only the bench gives", () => {
  it("is worth its tier among the crafts of its own kind", () => {
    const file = loadPoolFileFor("Titan Greaves");
    const base = findBase(file, "Titan Greaves");
    const tiers = [1, 2, 3].map((n) => file.crafted_mods.find((m) => m.id.replace(/_+$/, "") === `JunMaster2MovementVelocityAndCannotBeChilled${n}`)!).map((m) => real.craftedTier({ file, base }, m));
    expect(tiers).toEqual([3, 2, 1]);
  });

  it("finishes at the bench, on a craft of the tier asked for", () => {
    const { model, graph } = graphFor("Titan Greaves", 84, [{ group: "MovementVelocity", type: "MovementVelocityAndCannotBeChilled", minTier: 2 }]);
    const s = solveGraph(graph, costs({}));
    expect(at(s, graph, model.fresh)).toBeLessThan(Infinity);
    const ids = new Set([...graph.codes].flatMap((c) => model.moves(c)).filter((m) => m.kind === "bench" && m.job?.does === "wanted").flatMap((m) => m.variants.map((v) => v.id.replace(/_+$/, ""))));
    expect([...ids].sort()).toEqual(["JunMaster2MovementVelocityAndCannotBeChilled2", "JunMaster2MovementVelocityAndCannotBeChilled3"]);
  });
});

describe("a target that is too wide", () => {
  it("says how many states, and what makes it so", () => {
    const three: Target = [LIFE_FIRE_COLD[0]!, { kOf: 2, options: ["FireResistance", "ColdResistance", "LightningResistance"].map((group) => ({ group, minTier: 3 })) }];
    const wide = graphFor("Astral Plate", 86, three).model;
    expect(() => buildGraph(wide, [wide.fresh], undefined, 100)).toThrow(/more than 100 item states.*names 4 mods, 3 of them in one pick/);
    expect(() => buildGraph(plate.model, [plate.model.fresh], undefined, 100)).toThrow(/names 3 mods.*one fewer/);
  });
});

describe("the solve itself", () => {
  const w = costs({ [GREED]: 4, [ORBS.annulment]: 7, "Divine Orb": 200, [SPARE_BASE]: 5, [ORBS.alteration]: 0.1, [ORBS.transmutation]: 0.05, [ORBS.regal]: 0.14, [ORBS.augmentation]: 0.16 });
  const s = solveGraph(plate.graph, w);

  it("leaves no state where another move is better", () => {
    expect(s.worstGap).toBeLessThan(1e-7);
  });

  it("is never beaten by a route held to one method", () => {
    for (const b of ["essence", "fossil", "chaos", "magic", "exalt", "bench"] as const) {
      const one = solveGraph(plate.graph, w, { builder: b });
      expect(at(one, plate.graph, plate.model.fresh)).toBeGreaterThanOrEqual(at(s, plate.graph, plate.model.fresh) * (1 - 1e-9));
    }
  });

  it("only gets cheaper as an ingredient does", () => {
    const less = solveGraph(plate.graph, costs({ [GREED]: 2, [ORBS.annulment]: 7, "Divine Orb": 200, [SPARE_BASE]: 5, [ORBS.alteration]: 0.1, [ORBS.transmutation]: 0.05, [ORBS.regal]: 0.14, [ORBS.augmentation]: 0.16 }));
    for (let i = 0; i < plate.graph.codes.length; i++) expect(less.value[i]! <= s.value[i]! * (1 + 1e-9)).toBe(true);
  });
});

describe.each<[string, string, number, Target, Record<string, number>]>([
  ["body armour, three mods", "Astral Plate", 86, LIFE_FIRE_COLD, { [GREED]: 4, [ORBS.annulment]: 7, "Divine Orb": 200, [SPARE_BASE]: 5, [ORBS.alteration]: 0.1, [ORBS.transmutation]: 0.05, [ORBS.regal]: 0.14, [ORBS.augmentation]: 0.16 }],
  ["ring, two mods by alteration", "Two-Stone Ring", 84, [{ group: "IncreasedLife", minTier: 2 }, { group: "ChaosResistance", minTier: 3 }], { [ORBS.alteration]: 0.02, [ORBS.transmutation]: 0.02, [ORBS.augmentation]: 0.02, "Divine Orb": 50, [SPARE_BASE]: 3 }],
  ["ghastly eye", "Ghastly Eye Jewel", 84, [{ group: "AbyssJewelLife", minTier: 2 }, { group: "MinionAttackSpeedAndCastSpeed", minTier: 1 }], { [SPARE_BASE]: 5 }],
  ["wand, exalts cheap", "Imbued Wand", 84, [{ group: "WeaponCasterDamagePrefix", type: "WeaponSpellDamage", minTier: 3 }, { group: "IncreasedCastSpeed", minTier: 2 }], { [ORBS.exalted]: 0.3, [ORBS.annulment]: 0.4, [ORBS.chaos]: 30, "Divine Orb": 2, [SPARE_BASE]: 5 }],
])("%s", (_name, baseName, ilvl, target, named) => {
  const { model, graph, wb } = graphFor(baseName, ilvl, target);
  const w = costs(named);
  const s = solveGraph(graph, w);
  const start = graph.index.get(model.fresh)!;
  const V = s.value[start]!;

  it("simulated crafts average what the solve says", () => {
    const r = rollout(graph, s, start, { seed: 7, crafts: 20_000 });
    const mean = r.cost.reduce((a, b) => a + b, 0) / r.crafts;
    const sd = Math.sqrt(r.cost.reduce((a, b) => a + (b - mean) ** 2, 0) / r.crafts);
    const z = (mean - V) / (sd / Math.sqrt(r.crafts));
    process.stdout.write(`${baseName}: solved ${V.toFixed(3)}, simulated ${mean.toFixed(3)}, z ${z.toFixed(2)}\n`);
    expect(Math.abs(z)).toBeLessThan(4);
  });

  // The solver's arithmetic could be right about the wrong game. This plays the route on real items.
  it("costs the same when the route is played on real items", () => {
    const rng = makeRng(99);
    const costsSeen: number[] = [];
    let draws = 0;
    while (draws < 400_000) {
      let item = real.bareItem();
      let spent = 0;
      for (;;) {
        const m = s.moveOf(graph.index.get(model.stateOf(item))!);
        if (!m) break;
        item = perform(wb, item, m.move, rng);
        spent += m.cost;
        draws++;
      }
      costsSeen.push(spent);
    }
    const n = costsSeen.length;
    const mean = costsSeen.reduce((a, b) => a + b, 0) / n;
    const sd = Math.sqrt(costsSeen.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
    const z = (mean - V) / (sd / Math.sqrt(n));
    process.stdout.write(`${baseName}: solved ${V.toFixed(3)}, ${n} real crafts ${mean.toFixed(3)}, z ${z.toFixed(2)}\n`);
    expect(n).toBeGreaterThan(300);
    expect(Math.abs(z)).toBeLessThan(4);
  });
});

describe("rollout", () => {
  const w = costs({ [GREED]: 4, [SPARE_BASE]: 5, "Divine Orb": 200 });
  const s = solveGraph(plate.graph, w);
  const start = plate.graph.index.get(plate.model.fresh)!;
  it("is the same for the same seed and different for another", () => {
    const a = rollout(plate.graph, s, start, { seed: 7, crafts: 2_000 });
    expect(rollout(plate.graph, s, start, { seed: 7, crafts: 2_000 })).toEqual(a);
    expect(rollout(plate.graph, s, start, { seed: 8, crafts: 2_000 }).cost).not.toEqual(a.cost);
  });
  it("counts every ingredient it spends", () => {
    const r = rollout(plate.graph, s, start, { seed: 7, crafts: 2_000 });
    for (let i = 0; i < 50; i++) {
      const spent = r.ingredients.reduce((a, name, k) => a + r.used[k]![i]! * w.of(name), 0) + r.steps[i]! * w.click;
      expect(spent).toBeCloseTo(r.cost[i]!, 6);
    }
  });
  it("starts every sampled path at the item and ends it finished", () => {
    const r = rollout(plate.graph, s, start, { seed: 7, crafts: 2_000 });
    expect(r.paths.length).toBeGreaterThan(10);
    for (const p of r.paths) {
      expect(p.states[0]).toBe(start);
      expect(plate.model.finished(plate.graph.codes[p.states.at(-1)!]!)).toBe(true);
    }
  });
});
