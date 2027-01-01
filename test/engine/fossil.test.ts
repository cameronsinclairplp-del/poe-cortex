// Fossils: which ones Cortex uses, what each does to a mod's weight, and what can share a resonator.
// The figures are from Craft of Exile's 3.30 calculator, read 31/12/2026 (docs/moves-3.30.md).

import { describe, expect, it } from "vitest";
import { canShare, factor, fossilsFor, resonatorFor } from "../../src/engine/fossil.ts";
import { fossil } from "../../src/engine/craft.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import { makeRng } from "../../src/engine/rng.ts";
import { loadPoolFileFor } from "../helpers/data.ts";

const file = loadPoolFileFor("Astral Plate");
const f = (...names: string[]) => names.map((n) => file.fossils.find((x) => x.name === `${n} Fossil`)!);

describe("fossil weights", () => {
  it.each([
    ["one that boosts", ["Pristine"], ["life"], 10],
    ["one that leaves it alone", ["Pristine"], ["elemental", "fire", "resistance"], 1],
    ["a block beats a boost", ["Pristine"], ["defences", "life"], 0],
    ["two boosts add", ["Prismatic", "Scorched"], ["elemental", "fire", "resistance"], 16],
    ["two boosts add on another pair", ["Bound", "Pristine"], ["life", "minion"], 20],
    ["one fossil's boost and cut multiply", ["Serrated"], ["attack", "caster", "speed", "minion"], 1.5],
    ["a cut alone", ["Serrated"], ["caster", "speed"], 0.15],
  ] as const)("%s", (_, names, tags, want) => {
    expect(factor(f(...names), tags)).toBeCloseTo(want, 12);
  });

  it("uses only fossils whose whole effect is on the weights", () => {
    expect(fossilsFor(file).map((x) => x.name.replace(" Fossil", "")).sort()).toEqual([
      "Aberrant", "Aetheric", "Bound", "Corroded", "Deft", "Dense", "Frigid", "Fundamental", "Jagged", "Lucent", "Metallic", "Prismatic", "Pristine", "Scorched", "Serrated", "Shuddering",
    ]);
  });

  it("keeps opposite fossils apart", () => {
    const [scorched, frigid, prismatic, pristine, dense] = f("Scorched", "Frigid", "Prismatic", "Pristine", "Dense");
    expect(canShare(scorched!, frigid!)).toBe(false);
    expect(canShare(pristine!, dense!)).toBe(false);
    expect(canShare(scorched!, prismatic!)).toBe(true);
    expect(canShare(scorched!, scorched!)).toBe(false);
  });

  it("names the resonator by how many it holds", () => {
    expect([1, 2, 3].map(resonatorFor)).toEqual(["Primitive Chaotic Resonator", "Potent Chaotic Resonator", "Powerful Chaotic Resonator"]);
  });
});

describe("using a resonator", () => {
  const base = findBase(file, "Astral Plate");
  const wb = { file, base, ilvl: 86, pool: buildPool(file, base, 86) };
  it("rerolls a rare and never brings a blocked mod", () => {
    const rng = makeRng(3);
    const blocked = new Set(file.mods.filter((m) => m.implicit_tags.includes("defences")).map((m) => m.id));
    for (let i = 0; i < 500; i++) {
      const got = fossil(wb, { rarity: 2, mods: [] }, f("Pristine"), rng);
      expect(got.rarity).toBe(2);
      expect(got.mods.some((m) => blocked.has(m.id))).toBe(false);
    }
  });
  it("refuses a normal or magic item", () => {
    expect(() => fossil(wb, { rarity: 0, mods: [] }, f("Pristine"), makeRng(1))).toThrow(/rare/);
    expect(() => fossil(wb, { rarity: 1, mods: [] }, f("Pristine"), makeRng(1))).toThrow(/rare/);
  });
});
