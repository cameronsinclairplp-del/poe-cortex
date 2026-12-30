import { describe, expect, it } from "vitest";
import { familiesOf } from "../../src/craft/families.ts";
import { addPick, carryOver, removePick, toTarget, type Must, type Pick } from "../../src/craft/target.ts";
import { findBase } from "../../src/engine/pool.ts";
import { loadPoolFileFor } from "../helpers/data.ts";

const file = loadPoolFileFor("Astral Plate");
const families = familiesOf(file, findBase(file, "Astral Plate"));
const pick = (group: string, minTier = 2): Pick => {
  const f = families.find((x) => x.group === group)!;
  return { group, side: f.side, type: f.type, minTier };
};
const groups = (m: readonly Must[]): string[] => m.map((x) => `${x.options.map((o) => o.group).join("/")}:${x.need}`);

describe("the mods of a base", () => {
  it("are gathered into families with the best tier first", () => {
    const life = families.find((f) => f.group === "IncreasedLife")!;
    expect(life.name).toBe("Maximum Life");
    expect(life.tiers.map((t) => t.tier)).toEqual(life.tiers.map((_, i) => i + 1));
    expect(life.tiers[0]!.level).toBeGreaterThan(life.tiers[1]!.level);
  });

  it("all have different names", () => {
    expect(new Set(families.map((f) => f.name)).size).toBe(families.length);
    // A name covers every tier, so it has no tier's numbers in it.
    expect(families.filter((f) => f.tiers.length > 1 && /\(\d+-\d+\)/.test(f.name)).map((f) => f.name)).toEqual([]);
  });
});

describe("putting a target together", () => {
  const two = addPick(addPick([], pick("IncreasedLife")), pick("FireResistance"));

  it("adds must-haves, and lets one stand in for another", () => {
    expect(groups(two)).toEqual(["IncreasedLife:1", "FireResistance:1"]);
    expect(groups(addPick(two, pick("ColdResistance"), 1))).toEqual(["IncreasedLife:1", "FireResistance/ColdResistance:1"]);
  });

  it("changes the tier of a mod already picked where it stands", () => {
    const three = addPick(two, pick("IncreasedLife", 4));
    expect(groups(three)).toEqual(groups(two));
    expect(three[0]!.options[0]!.minTier).toBe(4);
  });

  it("moves a mod that is picked again somewhere else", () => {
    expect(groups(addPick(two, pick("IncreasedLife"), 1))).toEqual(["FireResistance/IncreasedLife:1"]);
  });

  it("stops at four", () => {
    const four = ["ColdResistance", "LightningResistance"].reduce<Must[]>((m, g) => addPick(m, pick(g)), two);
    expect(addPick(four, pick("Strength"))).toEqual(four);
    expect(groups(addPick(four, pick("Strength"), 0))[0]).toBe("IncreasedLife/Strength:1");
  });

  it("never asks for more than is left after taking one out", () => {
    const any: Must[] = [{ options: [pick("FireResistance"), pick("ColdResistance")], need: 2 }];
    expect(groups(removePick(any, "ColdResistance"))).toEqual(["FireResistance:1"]);
    expect(toTarget(any)).toEqual([{ kOf: 2, options: any[0]!.options }]);
    expect(toTarget(two)[0]).toEqual(pick("IncreasedLife"));
  });

  it("keeps what another base can roll", () => {
    const ring = loadPoolFileFor("Amethyst Ring");
    const kept = carryOver(addPick(two, pick("StunRecovery")), familiesOf(ring, findBase(ring, "Amethyst Ring")));
    expect(groups(kept)).toEqual(["IncreasedLife:1", "FireResistance:1"]);
  });
});
