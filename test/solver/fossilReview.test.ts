// Faults an adversarial review found in the fossil change on 31/12/2026, each kept from coming back.

import { describe, expect, it } from "vitest";
import * as craft from "../../src/engine/craft.ts";
import { ORBS } from "../../src/engine/currency.ts";
import { fossilsFor, RESONATORS } from "../../src/engine/fossil.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import { makeRng } from "../../src/engine/rng.ts";
import type { Target } from "../../src/engine/types.ts";
import { Model, SPARE_BASE } from "../../src/solver/model.ts";
import { solve, type SolveRequest } from "../../src/solver/solve.ts";
import type { SolveEvent } from "../../src/stream/events.ts";
import { loadPoolFileFor } from "../helpers/data.ts";

const run = (name: string, ilvl: number, target: Target, more: Partial<SolveRequest>): SolveEvent[] => {
  const file = loadPoolFileFor(name);
  const events: SolveEvent[] = [];
  solve({ file, baseId: findBase(file, name).id, ilvl, target, weights: {}, patience: "normal", seed: 3, crafts: 4_000, ...more }, (e) => events.push(e), () => 0);
  return events;
};
const nothing = (name: string): Record<string, number> => {
  const file = loadPoolFileFor(name);
  return Object.fromEntries([...Object.values(ORBS), ...RESONATORS, ...fossilsFor(file).map((f) => f.name), ...file.essences.map((e) => e.name), SPARE_BASE].map((n) => [n, 0]));
};
const chance = (e: SolveEvent[]): number => e.filter((x) => x.kind === "answer").at(-1)!.answer.chance!;
const oneEach = (name: string) => Object.fromEntries(fossilsFor(loadPoolFileFor(name)).map((f) => [f.name, 1]));
const BELT: Target = [{ group: "IncreasedLife", minTier: 9 }, { group: "FireResistance", minTier: 8 }];

describe("a stash with more fossils in it", () => {
  const start = { ...nothing("Leather Belt"), [ORBS.alchemy]: 1, [ORBS.chaos]: 2 };

  it("never does worse for having them", () => {
    const some = { ...start, "Primitive Chaotic Resonator": 30, "Bound Fossil": 20 };
    const a = chance(run("Leather Belt", 12, BELT, { stash: some }));
    const b = chance(run("Leather Belt", 12, BELT, { stash: { ...some, ...oneEach("Leather Belt"), "Bound Fossil": 20 } }));
    expect(a).toBeGreaterThan(0.9);
    expect(b).toBeGreaterThan(a - 0.02);
  });

  it("spreads one of each over different resonators", () => {
    const single = chance(run("Leather Belt", 12, BELT, { stash: { ...start, ...oneEach("Leather Belt"), "Primitive Chaotic Resonator": 16 } }));
    const pairs = chance(run("Leather Belt", 12, BELT, { stash: { ...start, ...oneEach("Leather Belt"), "Potent Chaotic Resonator": 8 } }));
    process.stdout.write(`belt, one of each fossil: singles ${(single * 100).toFixed(1)}%, pairs ${(pairs * 100).toFixed(1)}%\n`);
    expect(single).toBeGreaterThan(0.86);
    expect(pairs).toBeGreaterThan(0.8);
  });
});

describe("a mod group that is on both sides", () => {
  it.each([
    ["prefix", 9, 3],
    ["suffix", 3, 2],
  ] as const)("cannot come twice: %s life regeneration on a Ghastly Eye", { timeout: 60_000 }, (side, tier, life) => {
    const file = loadPoolFileFor("Ghastly Eye Jewel");
    const base = findBase(file, "Ghastly Eye Jewel");
    const target: Target = [{ group: "AbyssJewelLife", minTier: life }, { group: "MinionLifeRegeneration", side, minTier: tier }];
    const model = new Model({ file, base, ilvl: 86, target });
    const wb = { file, base, ilvl: 86, pool: buildPool(file, base, 86) };
    const rare = { rarity: 2 as const, mods: [] };
    const hit = (o: { to: readonly number[]; chances: readonly number[] }) => o.to.reduce((a, t, i) => a + (model.finished(t) ? o.chances[i]! : 0), 0);
    const best = model.moves(model.stateOf(rare)).filter((m) => m.kind === "fossil").sort((a, b) => hit(b.outcomes) - hit(a.outcomes))[0]!;
    const fossils = best.variants[0]!.id.split(" + ").map((n) => file.fossils.find((f) => f.name === n)!);
    const rng = makeRng(9);
    const rolls = 150_000;
    let hits = 0;
    for (let i = 0; i < rolls; i++) if (model.finished(model.stateOf(craft.fossil(wb, rare, fossils, rng)))) hits++;
    const p = hit(best.outcomes);
    expect(Math.abs(hits - p * rolls) / Math.sqrt(p * (1 - p) * rolls)).toBeLessThan(4);
  });
});

describe("a fractured item", () => {
  it("gets mixes picked for what is left to roll", () => {
    const file = loadPoolFileFor("Decimation Bow");
    const base = findBase(file, "Decimation Bow");
    const cold = buildPool(file, base, 66).pool.find((m) => m.group === "ColdDamage" && m.tier === 8)!;
    const start = { rarity: 2 as const, mods: [{ id: cold.id, side: cold.side, groups: [cold.group], type: cold.type, tier: cold.tier, crafted: false, fractured: true, meta: null }] };
    const target: Target = [{ group: "ColdDamage", minTier: 8 }, { group: "IncreaseSocketedGemLevel", minTier: 2 }, { group: "LifeGainPerTarget", minTier: 4 }];
    const found = new Model({ file, base, ilvl: 66, target, start, allow: ["fractured-reroll"] }).bestFossils()!;
    expect(found.best.at(-1)!.hit).toBeGreaterThan(0.045);
  });
});

describe("what the page is told", () => {
  const life: Target = [{ group: "IncreasedLife", minTier: 4 }, { group: "FireResistance", minTier: 4 }];
  const reason = (off: string[]) => run("Astral Plate", 73, life, { off, crafts: 200 }).find((e) => e.kind === "off" && e.role === "fossil");

  it("says fossils are switched off when all of them, or every resonator, are", () => {
    expect(reason(fossilsFor(loadPoolFileFor("Astral Plate")).map((f) => f.name))).toMatchObject({ reason: "Switched off" });
    expect(reason([...RESONATORS])).toMatchObject({ reason: "Switched off" });
  });

  it("names no fossils for an item that is finished", () => {
    const file = loadPoolFileFor("Astral Plate");
    const { pool } = buildPool(file, findBase(file, "Astral Plate"), 73);
    const mods = life.map((t) => pool.find((m) => m.group === (t as { group: string }).group && m.tier === 4)!)
      .map((m) => ({ id: m.id, side: m.side, groups: [m.group], type: m.type, tier: m.tier, crafted: false, fractured: false, meta: null }));
    expect(run("Astral Plate", 73, life, { start: { rarity: 2, mods } }).some((e) => e.kind === "fossils")).toBe(false);
  });

  it("gives a method no chance of its own when none of what it uses is in the stash", () => {
    const e = run("Astral Plate", 73, life, { stash: { ...nothing("Astral Plate"), [ORBS.alchemy]: 6, [ORBS.chaos]: 6 } });
    const of = (role: string) => e.filter((x) => x.kind === "critic" && x.role === role && x.method === "Fossils").map((x) => (x as { chance: number }).chance);
    expect(of("fossil")).toEqual([0]);
  });
});
