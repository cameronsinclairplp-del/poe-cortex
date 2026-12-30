// The three ways in (BRIEF.md section 5), each through to an answer: a paste, a Path of Building
// import and a target picked by hand. Cameron's own three items are among the pastes.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { familiesOf } from "../../src/craft/families.ts";
import { itemView, PasteError, requestFor, subjectFromPaste, targetViews, type Files, type Subject } from "../../src/craft/plan.ts";
import { baseOf, classOf, rareItems, readMods } from "../../src/craft/pob.ts";
import { addPick, type Must } from "../../src/craft/target.ts";
import { findBase } from "../../src/engine/pool.ts";
import type { PriceSnapshot } from "../../src/prices/types.ts";
import { emptyProfile } from "../../src/profile/profile.ts";
import { solve } from "../../src/solver/solve.ts";
import { emptyView, applyEvent, type View } from "../../src/stream/view.ts";
import { loadIndex, loadOtherMods, loadPoolFileByClass, loadPoolFileFor, readFixture, ROOT } from "../helpers/data.ts";

const prices = JSON.parse(readFileSync(resolve(ROOT, "public/prices/Covens.json"), "utf8")) as PriceSnapshot;
const files: Files = { index: async () => loadIndex(), pool: async (c) => loadPoolFileByClass(c), other: async () => loadOtherMods() };

const fresh = (name: string, ilvl: number): Subject => {
  const file = loadPoolFileFor(name);
  return { file, base: findBase(file, name), ilvl, pasted: null };
};
/** Picks by the group and tier, and by type where a group has several. */
function musts(s: Subject, ...picks: [group: string, tier: number, type?: string][]): Must[] {
  const all = familiesOf(s.file, s.base);
  return picks.reduce<Must[]>((m, [group, minTier, type]) => {
    const f = all.find((x) => x.group === group && (!type || x.type === type))!;
    return addPick(m, { group, side: f.side, type: f.type, minTier });
  }, []);
}
function screen(s: Subject, m: readonly Must[]): View {
  let v = emptyView();
  solve({ ...requestFor(s, m, emptyProfile(), prices)!, crafts: 400 }, (e) => (v = applyEvent(v, e)), () => 0);
  return v;
}
function reaches(v: View): void {
  expect(v.error).toBeNull();
  expect(v.phase).toBe("settled");
  expect(v.answer!.next).not.toBe("");
  expect(v.answer!.route.length).toBeGreaterThan(0);
  expect(v.checks.filter((c) => c.result === "failed")).toEqual([]);
}

describe("a pasted item", () => {
  // Each target keeps what is good on the item and asks for something it does not have.
  it.each<[string, [string, number, string?][], number]>([
    ["magic-body-armour-prefix-suffix", [["IncreasedLife", 3], ["FireResistance", 3], ["ColdResistance", 3]], 1],
    ["rare-staff-crafted-rank-gem-level", [["IncreaseSpecificSocketedGemLevel", 1, "GlobalIncreasePhysicalSpellSkillGemLevel"], ["IncreaseSocketedGemLevel", 1, "GlobalIncreaseSpellSkillGemLevel"], ["CriticalStrikeMultiplier", 1], ["SpellCriticalStrikeChanceIncrease", 2]], 3],
    ["rare-body-armour-fractured-delve-eldritch-heist-enchant", [["DefencesPercent", 1, "LocalEnergyShieldPercent"], ["BaseLocalDefences", 1, "LocalEnergyShield"], ["ChaosResistance", 3]], 2],
  ])("of Cameron's, %s, reaches an answer", async (name, want, met) => {
    const s = await subjectFromPaste(readFixture(name).text, files);
    const m = musts(s, ...want);
    expect(targetViews(m, familiesOf(s.file, s.base), s).filter((t) => t.met)).toHaveLength(met);
    reaches(screen(s, m));
  });

  it("draws the odds against something whose use varies, not the one spare base every craft takes", async () => {
    const s = await subjectFromPaste(readFixture("rare-body-armour-fractured-delve-eldritch-heist-enchant").text, files);
    const v = screen(s, musts(s, ["IncreasedLife", 2], ["BaseLocalDefences", 2, "LocalEnergyShield"]));
    expect(v.needs.map((n) => n.ingredient)).toContain("Spare base");
    expect(v.curveOf).toMatch(/Essence/);
    expect(v.curve.length).toBeGreaterThan(3);
  });

  it("shows each mod as it stands against the target", async () => {
    const s = await subjectFromPaste(readFixture("rare-body-armour-fractured-delve-eldritch-heist-enchant").text, files);
    const v = itemView(s, musts(s, ["DefencesPercent", 1, "LocalEnergyShieldPercent"]));
    expect([v.name, v.base, v.rarity, v.ilvl]).toEqual(["Apocalypse Coat", "Twilight Regalia", "Rare", 88]);
    expect(v.mods.map((m) => m.standing)).toEqual(["wanted", "junk", "junk", "junk", "junk", "junk"]);
    expect(v.mods.find((m) => m.flags!.includes("fractured"))!.text).toMatch(/Dexterity Gems/);
    expect(v.prefixes).toEqual(["wanted", "junk", "junk"]);
  });

  it.each<[string, string, RegExp]>([
    ["nothing", "  ", /Nothing was pasted|not an item/],
    ["something else", "hello there", /not an item copied from the game.*Ctrl\+Alt\+C.*Line 1 reads "hello there"/],
    ["a kind of item not covered", "Item Class: Maps\nRarity: Rare", /does not cover.*Line 1 reads "Item Class: Maps"/],
  ])("says what to do about %s", async (_, text, why) => {
    await expect(subjectFromPaste(text, files)).rejects.toThrow(why);
    await expect(subjectFromPaste(text, files)).rejects.toThrow(PasteError);
  });

  it("names the line of a mod it does not know", async () => {
    const text = readFixture("rare-staff-crafted-rank-gem-level").text.replaceAll("Archon's", "Madeup");
    await expect(subjectFromPaste(text, files)).rejects.toThrow(/unknown prefix "Madeup".*Line \d+ reads/);
  });
});

describe("a Path of Building import", () => {
  it("reaches an answer from the mods read off the build's item", () => {
    const [item] = rareItems(`<PathOfBuilding><Items><Item id="1">
Rarity: RARE
Made Up Grip
Two-Stone Ring
Item Level: 84
Implicits: 1
+14% to Fire and Cold Resistances
+75 to maximum Life
+44% to Fire Resistance
{crafted}+26% to Cold Resistance
</Item></Items></PathOfBuilding>`);
    const file = loadPoolFileByClass(classOf(item!, loadIndex())!);
    const base = baseOf(item!, file)!;
    expect(file.implicit_mods[base.implicits[0]!]!.text).toMatch(/Fire and Cold/);
    const read = readMods(item!, file, base);
    expect(read.unread).toEqual([]);
    reaches(screen({ file, base, ilvl: 84, pasted: null }, read.mods.reduce<Must[]>((m, x) => addPick(m, x.pick!), [])));
  });
});

describe("a target picked by hand", () => {
  it("reaches an answer from a fresh base", () => {
    const s = fresh("Titan Greaves", 84);
    reaches(screen(s, musts(s, ["MovementVelocity", 2, "MovementVelocityAndCannotBeChilled"], ["IncreasedLife", 3], ["FireResistance", 3])));
  });

  it("asks for nothing until there is a mod to ask for", () => {
    expect(requestFor(fresh("Titan Greaves", 84), [], emptyProfile(), prices)).toBeNull();
  });

  it("says which item level a pick needs", () => {
    const s = fresh("Astral Plate", 80);
    const m = musts(s, ["IncreasedLife", 1], ["FireResistance", 3]);
    expect(targetViews(m, familiesOf(s.file, s.base), s).map((t) => t.overCap)).toEqual(["Needs item level 86", undefined]);
    expect(screen(s, m).error).toMatch(/item level 86/);
  });
});
