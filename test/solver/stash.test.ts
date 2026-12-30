// The stash planner against the exact best chance, on crafts small enough to put every stash count
// inside the state. BRIEF.md section 7: within 3 points.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Held } from "../../src/engine/craft.ts";
import { ORBS } from "../../src/engine/currency.ts";
import { makeRng } from "../../src/engine/rng.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import type { Target } from "../../src/engine/types.ts";
import type { PriceSnapshot } from "../../src/prices/types.ts";
import { buildGraph, type Graph } from "../../src/solver/graph.ts";
import { Model, SPARE_BASE } from "../../src/solver/model.ts";
import type { Costs } from "../../src/solver/policy.ts";
import { planStash, playStash, type Stash } from "../../src/solver/stash.ts";
import type { UnconfirmedId } from "../../src/solver/unconfirmed.ts";
import { seedWeights } from "../../src/solver/weights.ts";
import { loadPoolFileFor, ROOT } from "../helpers/data.ts";
import { exactBest } from "../helpers/exact.ts";

function graph(name: string, ilvl: number, target: Target, start?: Held, allow: UnconfirmedId[] = []): Graph {
  const file = loadPoolFileFor(name);
  const model = new Model({ file, base: findBase(file, name), ilvl, target, allow, ...(start ? { start } : {}) });
  return buildGraph(model, start ? [model.stateOf(start), model.fresh] : [model.fresh]);
}
/** A rare item with these mods on it. */
function rare(name: string, ilvl: number, mods: readonly [group: string, tier: number, fractured?: boolean][]): Held {
  const file = loadPoolFileFor(name);
  const { pool } = buildPool(file, findBase(file, name), ilvl);
  return {
    rarity: 2,
    mods: mods.map(([group, tier, fractured = false]) => {
      const m = pool.find((x) => x.group === group && x.tier === tier)!;
      return { id: m.id, side: m.side, groups: [m.group], type: m.type, tier, crafted: false, fractured, meta: null };
    }),
  };
}
const prices = JSON.parse(readFileSync(resolve(ROOT, "public/prices/Covens.json"), "utf8")) as PriceSnapshot;
/** The weights the site starts from. */
function siteCosts(name: string, ilvl: number): Costs {
  const file = loadPoolFileFor(name);
  const w = seedWeights(prices, file, findBase(file, name), ilvl);
  return { of: (n) => w[n] ?? 1, click: 0.1 };
}
const PRICE: Record<string, number> = { [ORBS.alteration]: 0.1, [ORBS.transmutation]: 0.1, [ORBS.augmentation]: 0.1, [ORBS.regal]: 0.5, [ORBS.annulment]: 7, "Divine Orb": 200, [SPARE_BASE]: 2 };
const costs: Costs = { of: (n) => PRICE[n] ?? 1, click: 0.1 };

const { transmutation: T, alteration: A, augmentation: U, regal: R, alchemy: Y, chaos: C, exalted: X, annulment: N, scouring: S } = ORBS;
const GHASTLY: Target = [{ group: "AbyssJewelLife", minTier: 2 }];
const RING: Target = [{ group: "IncreasedLife", minTier: 5 }, { group: "FireResistance", minTier: 5 }];
const PLATE: Target = [{ group: "IncreasedLife", side: "prefix", minTier: 4 }];
const HATRED = "Deafening Essence of Hatred";
const cases: [string, string, number, Target, Stash][] = [
  ["alterations only", "Ghastly Eye Jewel", 84, GHASTLY, { [T]: 1, [A]: 30, [U]: 10 }],
  ["alterations and spare bases", "Ghastly Eye Jewel", 84, GHASTLY, { [T]: 4, [A]: 12, [U]: 6, [SPARE_BASE]: 3, [C]: 3, [Y]: 2 }],
  ["the last exalt with nothing to clear up", "Ghastly Eye Jewel", 84, GHASTLY, { [Y]: 2, [X]: 3, [S]: 1 }],
  ["annul or start again", "Ghastly Eye Jewel", 84, GHASTLY, { [T]: 2, [A]: 5, [R]: 2, [X]: 3, [N]: 3, [S]: 2 }],
  ["chaos on a ring", "Two-Stone Ring", 84, RING, { [Y]: 2, [C]: 15, [X]: 4, [N]: 3 }],
  ["a mixed stash on a ring", "Two-Stone Ring", 84, RING, { [T]: 2, [A]: 8, [R]: 2, [X]: 2, [Y]: 2, [C]: 6 }],
  ["plenty of scours, few alchemies", "Two-Stone Ring", 84, RING, { [Y]: 5, [S]: 8, [X]: 6, [C]: 2 }],
  ["essence of the wrong mod", "Astral Plate", 86, PLATE, { [HATRED]: 6, [X]: 5, [N]: 3, [S]: 2 }],
  ["bench chaos", "Astral Plate", 86, PLATE, { [C]: 12, [Y]: 3, [A]: 6, [T]: 1 }],
  ["one of each", "Two-Stone Ring", 84, RING, { [T]: 1, [A]: 1, [U]: 1, [R]: 1, [Y]: 1, [C]: 1, [X]: 1, [N]: 1, [S]: 1, [SPARE_BASE]: 1 }],
];

describe("the planner is within 3 points of the exact best", () => {
  it.each(cases)("%s", (label, name, ilvl, target, stash) => {
    const g = graph(name, ilvl, target);
    const best = exactBest(g, stash);
    const t0 = performance.now();
    const plan = planStash(g, costs, 0, stash, { seed: 5, crafts: 20_000 });
    process.stdout.write(`${label}: exact ${(best * 100).toFixed(2)}, plan ${(plan.score.chance * 100).toFixed(2)}, first try ${(playStash(g, costs, 0, stash, { seed: 5, crafts: 20_000 }).score.chance * 100).toFixed(2)}, ${plan.tried} tries, ${g.codes.length} states, ${(performance.now() - t0).toFixed(0)} ms, blocked by ${plan.score.blockedBy[0]?.ingredient}\n`);
    expect(best).toBeGreaterThan(0.01);
    expect(plan.score.chance).toBeLessThan(best + 4 * plan.score.noise);
    expect(plan.score.chance).toBeGreaterThan(best - 0.03);
  });
});

describe("the planner with an item in hand, at the site's own weights", () => {
  // Found by the review. In each, no single weight moved alone leads to the best route.
  const LIFE5: Target = [{ group: "IncreasedLife", side: "prefix", minTier: 5 }];
  const JEWEL = "Ghastly Eye Jewel", few: Stash = { [C]: 1, [X]: 5, [N]: 3, [S]: 3, [A]: 6, [T]: 1 };
  const found: [string, string, number, Target, Held | undefined, UnconfirmedId[], Stash][] = [
    ["an empty rare jewel", JEWEL, 84, GHASTLY, rare(JEWEL, 84, []), [], few],
    ["a plate with one resistance", "Astral Plate", 86, LIFE5, rare("Astral Plate", 86, [["FireResistance", 7]]), [], { [X]: 2, [N]: 1, [Y]: 5, "Divine Orb": 3 }],
    ["a fresh ring", "Two-Stone Ring", 84, RING, undefined, [], { [Y]: 4, [S]: 4, [SPARE_BASE]: 3, [X]: 4, "Deafening Essence of Anger": 1 }],
    ["a fractured ring", "Two-Stone Ring", 84, [{ group: "IncreasedLife", minTier: 4 }, { group: "FireResistance", minTier: 4 }], rare("Two-Stone Ring", 84, [["FireResistance", 2, true]]), ["fractured-reroll"], { [C]: 1, [X]: 3, [S]: 1, [Y]: 2, "Divine Orb": 3, "Deafening Essence of Greed": 1, [A]: 1 }],
  ];
  it.each(found)("%s", (label, name, ilvl, target, start, allow, stash) => {
    const g = graph(name, ilvl, target, start, allow);
    const best = exactBest(g, stash);
    for (const seed of [1, 13]) {
      const { score, tried } = planStash(g, siteCosts(name, ilvl), 0, stash, { seed, crafts: 20_000 });
      process.stdout.write(`${label}, seed ${seed}: exact ${(best * 100).toFixed(2)}, plan ${(score.chance * 100).toFixed(2)}, ${tried} tries\n`);
      expect(score.chance).toBeGreaterThan(best - 0.03);
      expect(score.chance).toBeLessThan(best + 4 * score.noise);
    }
  }, 240_000);
});

describe("what ran out", () => {
  it("does not name an ingredient that is still there", () => {
    const g = graph("Two-Stone Ring", 84, [{ group: "IncreasedLife", minTier: 3 }]);
    const { score } = playStash(g, siteCosts("Two-Stone Ring", 84), 0, { [T]: 6, [A]: 60 }, { seed: 1, crafts: 4_000 });
    for (const name of new Set([score.runsOutFirst, ...score.blockedBy.map((b) => b.ingredient)])) {
      if (name !== null) expect(name).toBe(A);
    }
  });
});

describe("a stash too big to play out in full", () => {
  it("tries a second set of weights however little it may work", () => {
    const g = graph("Two-Stone Ring", 84, RING);
    expect(planStash(g, costs, 0, { [Y]: 5, [S]: 8, [X]: 6, [C]: 2 }, { seed: 1, crafts: 2_000, work: 1 }).tried).toBe(2);
  });

  it("stops at its limit, and says how many crafts it played", () => {
    const g = graph("Astral Plate", 86, [{ group: "IncreasedLife", side: "prefix", minTier: 1 }, { group: "FireResistance", minTier: 1 }, { group: "ColdResistance", minTier: 1 }]);
    const stash = { [T]: 100_000, [A]: 100_000, [U]: 100_000, [R]: 300, [X]: 20, [N]: 20, [S]: 300 };
    const plan = planStash(g, siteCosts("Astral Plate", 86), 0, stash, { seed: 1, crafts: 20_000, work: 2e8 });
    expect(plan.score.crafts).toBeLessThan(20_000);
    expect(plan.score.used.get(A)!.length).toBe(plan.score.crafts);
    expect(plan.score.batches.at(-1)!.done).toBe(plan.score.crafts);
    expect(plan.score.draws).toBeLessThan(12_000_000);
  }, 240_000);
});

describe("the planner on stashes nobody picked", () => {
  // The hand-picked cases above shaped the search, so these are drawn at random.
  const crafts: [string, Graph, string[]][] = [
    ["jewel", graph("Ghastly Eye Jewel", 84, GHASTLY), []],
    ["plate", graph("Astral Plate", 86, PLATE), [HATRED, "Deafening Essence of Greed"]],
    ["ring", graph("Two-Stone Ring", 84, RING), []],
  ];
  it("stays within 3 points of the exact best", () => {
    const rng = makeRng(29);
    const gaps: number[] = [];
    for (let n = 0; gaps.length < 12; n++) {
      const [label, g, essences] = crafts[n % 3]!;
      const all = [T, A, U, R, Y, C, X, N, S, SPARE_BASE, ...essences];
      const stash: Record<string, number> = {};
      let size = 1;
      for (let k = 0; k < 4 + rng() * 4; k++) {
        const name = all[Math.floor(rng() * all.length)]!;
        const many = 1 + Math.floor(rng() ** 2 * 14);
        if (name in stash || size * (many + 1) > 3_000_000 / g.codes.length) continue;
        stash[name] = many;
        size *= many + 1;
      }
      const best = exactBest(g, stash);
      if (best < 0.02 || best > 0.98) continue;
      const plan = planStash(g, costs, 0, stash, { seed: n, crafts: 20_000 });
      const gap = best - plan.score.chance;
      expect(gap, `${label} ${JSON.stringify(stash)}`).toBeLessThan(0.03);
      expect(-gap, `${label} ${JSON.stringify(stash)}`).toBeLessThan(4 * plan.score.noise);
      gaps.push(gap * 100);
    }
    process.stdout.write(`${gaps.length} random stashes: average gap ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(2)} points, worst ${Math.max(...gaps).toFixed(2)}\n`);
  }, 240_000);

  it("gives the same plan for the same seed, and a sure thing for a full stash", () => {
    const [, g] = crafts[1]!;
    const stash = { [C]: 12, [Y]: 3, [A]: 6, [T]: 1 };
    const [a, b] = [1, 2].map(() => planStash(g, costs, 0, stash, { seed: 9, crafts: 5_000 }));
    expect(a!.score.chance).toBe(b!.score.chance);
    expect(Array.from(a!.route.act)).toEqual(Array.from(b!.route.act));
    const rich = Object.fromEntries([T, A, U, R, Y, C, X, N, S, SPARE_BASE].map((n) => [n, 100_000]));
    expect(planStash(g, costs, 0, rich, { seed: 9, crafts: 5_000 }).score.chance).toBe(1);
    expect(planStash(g, costs, 0, {}, { seed: 9, crafts: 500 }).score.chance).toBe(0);
  });
});
