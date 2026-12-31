import { describe, expect, it } from "vitest";
import { familiesOf } from "../../src/craft/families.ts";
import { quickTargets } from "../../src/craft/quick.ts";
import { toTarget } from "../../src/craft/target.ts";
import { findBase } from "../../src/engine/pool.ts";
import { Model } from "../../src/solver/model.ts";
import { loadPoolFileFor } from "../helpers/data.ts";

const quick = (name: string, ilvl: number) => {
  const file = loadPoolFileFor(name);
  const base = findBase(file, name);
  return { file, base, all: quickTargets(familiesOf(file, base), ilvl) };
};

describe("one-tap targets", () => {
  it.each([
    ["Astral Plate", 73, ["Life and any two resistances"]],
    ["Titan Greaves", 73, ["Movement speed, life and any two resistances", "Life and any two resistances"]],
    ["Imbued Wand", 73, ["Spell damage and cast speed"]],
    ["Convoking Wand", 73, ["Minion damage, and minion attack and cast speed", "Minion gem levels, and minion attack and cast speed"]],
    ["Ghastly Eye Jewel", 73, ["Life, and minion attack and cast speed"]],
  ])("%s at %i", (name, ilvl, wanted) => {
    const { file, base, all } = quick(name, ilvl);
    expect(all.map((q) => q.name)).toEqual(expect.arrayContaining(wanted));
    expect(all.length).toBeLessThanOrEqual(3);
    // Every one is a target the solver takes, at tiers this item level rolls.
    for (const q of all) {
      const model = new Model({ file, base, ilvl, target: toTarget(q.musts) });
      const fams = familiesOf(file, base);
      for (const p of q.musts.flatMap((m) => m.options)) {
        const f = fams.find((x) => x.group === p.group && x.type === p.type && x.side === p.side)!;
        expect(f.tiers.some((t) => t.tier === p.minTier && t.level <= ilvl), `${q.name}: ${p.group}`).toBe(true);
      }
      expect(model.wanted).toBeGreaterThan(1);
    }
  });

  it("asks for lower tiers of a lower item level", () => {
    const life = (ilvl: number) => quick("Astral Plate", ilvl).all[0]!.musts[0]!.options[0]!.minTier;
    expect(life(60)).toBeGreaterThan(life(86));
  });

  it("offers nothing where the base cannot roll it", () => {
    expect(quick("Astral Plate", 1).all.every((q) => q.musts.every((m) => m.options.length >= m.need))).toBe(true);
  });
});
