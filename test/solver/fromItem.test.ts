// A pasted item becomes a real item the moves can work on, and then a state. Cameron's own three
// pastes are the ones that have to work.

import { describe, expect, it } from "vitest";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import type { Target } from "../../src/engine/types.ts";
import type { Item } from "../../src/parse/itemText.ts";
import { CannotPlanError, heldFromItem } from "../../src/solver/fromItem.ts";
import { Model } from "../../src/solver/model.ts";
import { loadOtherMods, loadPoolFileByClass, parseItemFromText, readFixture } from "../helpers/data.ts";

function load(name: string, target: Target) {
  const item = parseItemFromText(readFixture(name).text);
  const file = loadPoolFileByClass(item.itemClass);
  const base = findBase(file, item.base.name);
  const held = heldFromItem(item, file, base, loadOtherMods());
  const model = new Model({ file, base, ilvl: item.ilvl, target, start: held });
  return { item, file, base, held, model, state: model.stateOf(held) };
}

const kinds = (m: Model, s: number) => new Set(m.moves(s).map((x) => x.kind));

describe("Cameron's three items", () => {
  it("reads the staff: full suffixes with the bench craft among them", () => {
    const { held, model, state } = load("rare-staff-crafted-rank-gem-level", [
      { group: "IncreasedCastSpeed", minTier: 1 },
    ]);
    expect(held.mods.length).toBe(6);
    expect(held.mods.filter((m) => m.crafted).length).toBe(1);
    expect(model.finished(state)).toBe(true);
    expect(model.moves(state)).toEqual([]);
  });

  it("reads the regalia: a fractured mod nothing can roll stays put, and rerolls are not offered", () => {
    const { held, model, state } = load("rare-body-armour-fractured-delve-eldritch-heist-enchant", [{ group: "FireResistance", minTier: 2 }]);
    expect(held.mods.filter((m) => m.fractured).map((m) => m.id)).toEqual(["DelveDexterityGemLevel1"]);
    expect(model.missing(state)).toBe(1);
    expect(model.junk(state)).toBe(33);
    const k = kinds(model, state);
    for (const off of ["chaos", "essence", "scour", "exalt"] as const) expect(k.has(off), off).toBe(false);
    for (const on of ["annul", "remove-crafted", "spare-base"] as const) expect(k.has(on), on).toBe(true);
    // Annulment can never take the fractured mod: five mods to pick from, not six.
    const annul = model.moves(state).find((m) => m.kind === "annul")!;
    expect(Math.min(...annul.outcomes.chances)).toBeCloseTo(1 / 5, 12);
    // A spare base has no fractured mod.
    const spare = model.moves(state).find((m) => m.kind === "spare-base")!;
    expect(spare.outcomes.to).toEqual([model.fresh]);
  });

  it("reads the magic plate: life is on it at tier 3, so a regal can finish it", () => {
    const { held, model, state } = load("magic-body-armour-prefix-suffix", [{ group: "IncreasedLife", minTier: 3 }, { group: "FireResistance", minTier: 3 }]);
    expect(held.rarity).toBe(1);
    expect(model.missing(state)).toBe(1);
    expect(kinds(model, state).has("regal")).toBe(true);
    expect(kinds(model, state).has("augment")).toBe(false);
    const strict = load("magic-body-armour-prefix-suffix", [{ group: "IncreasedLife", minTier: 1 }]);
    expect(strict.model.missing(strict.state)).toBe(1);
  });
});

describe("items Cortex cannot plan for", () => {
  const base = parseItemFromText(readFixture("magic-body-armour-prefix-suffix").text);
  const tryIt = (change: Partial<Item>) => () => {
    const file = loadPoolFileByClass("Body Armour");
    return heldFromItem({ ...base, ...change }, file, findBase(file, base.base.name));
  };
  it.each<[string, Partial<Item>, RegExp]>([
    ["corrupted", { corrupted: true }, /corrupted/i],
    ["mirrored", { mirrored: true }, /mirrored/i],
    ["unique", { rarity: "unique" }, /unique/i],
    ["shaped", { influences: ["shaper"] }, /influence/i],
    ["a one mod lock", { metamods: [{ kind: "prefixes-locked", count: 1 }] }, /lock/i],
  ])("says why for %s", (_n, change, why) => {
    expect(tryIt(change)).toThrow(CannotPlanError);
    expect(tryIt(change)).toThrow(why);
  });

  it("takes exarch and eater implicits, which do not change what can roll", () => {
    expect(tryIt({ influences: ["searing-exarch"] })).not.toThrow();
  });

  it("refuses a base whose implicit changes how many mods it can hold", () => {
    const file = loadPoolFileByClass("Ring");
    const odd = file.bases.find((b) => b.name === "Helical Ring")!;
    expect(() => new Model({ file, base: odd, ilvl: 86, target: [{ group: "IncreasedLife", minTier: 3 }] })).toThrow(/Helical Ring/);
  });
});

it("keeps buildPool's tier for every pool mod it reads", () => {
  const { held, file, base } = load("magic-body-armour-prefix-suffix", [{ group: "IncreasedLife", minTier: 3 }]);
  const pool = buildPool(file, base, 1000).pool;
  for (const m of held.mods) expect(m.tier).toBe(pool.find((p) => p.id === m.id)!.tier);
});
