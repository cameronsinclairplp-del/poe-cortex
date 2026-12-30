import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { baseOf, BuildError, classOf, decodeBuild, rareItems, readMods, type ReadItem } from "../../src/craft/pob.ts";
import { loadIndex, loadPoolFileByClass } from "../helpers/data.ts";

/** A made-up build, packed the way Path of Building packs one. */
const code = (xml: string): string => deflateSync(Buffer.from(xml)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
const item = (id: number, text: string): string => `<Item id="${id}">\n\t\t\t${text.trim()}\n<ModRange range="0.5" id="1"/>\n</Item>`;
const HELMET = `
Rarity: RARE
Test Visor
Prophet Crown
Item Level: 84
LevelReq: 63
Implicits: 1
+1% to maximum Lightning Resistance
18% increased Armour and Energy Shield
+142 to maximum Life
20% increased Rarity of Items found
+47% to Cold Resistance
9% increased Stun and Block Recovery`;
const MADE = `
Rarity: RARE
New Item
Astral Plate
Prefix: {range:0.5}IncreasedLife8
Prefix: None
Suffix: {range:1}FireResist5
Item Level: 86
Implicits: 0
{range:0.5}+(90-99) to maximum Life
{crafted}+(29-35)% to Cold Resistance
{range:1}+(30-35)% to Fire Resistance`;
const xml = `<?xml version="1.0"?><PathOfBuilding><Items activeItemSet="2">${item(1, HELMET)}${item(2, MADE)}${item(3, "Rarity: UNIQUE\nTabula Rasa\nSimple Robe\nImplicits: 0")}${item(4, "Rarity: RARE\nA &amp; B\nSmall Cluster Jewel\nItem Level: 80\nImplicits: 0\n+5 to maximum Mana")}
<ItemSet id="1"><Slot name="Gloves" itemId="1"/></ItemSet><ItemSet id="2"><Slot name="Helmet" itemId="1"/><Slot itemId="0" name="Boots"/></ItemSet></Items></PathOfBuilding>`;

const read = (text: string): ReadItem => {
  const [it1] = rareItems(`<PathOfBuilding><Items>${item(1, text)}</Items></PathOfBuilding>`);
  const file = loadPoolFileByClass(classOf(it1!, loadIndex())!);
  return readMods(it1!, file, baseOf(it1!, file)!);
};
const short = (r: ReadItem): string[] => r.mods.map((m) => `${m.side} ${m.pick?.group ?? m.why} T${m.tier}`);

describe("a Path of Building code", () => {
  it("unpacks to the build, spaces and line breaks or not", async () => {
    expect(await decodeBuild(code(xml).replace(/(.{60})/g, "$1\n"))).toBe(xml);
  });

  it.each(["", "hello", "Item Class: Rings\nRarity: Rare", "A".repeat(200), code("<Other/>".repeat(20))])("says what to do about something else: %s", async (text) => {
    await expect(decodeBuild(text)).rejects.toThrow(BuildError);
    await expect(decodeBuild(text)).rejects.toThrow(/Path of Building/);
  });

  it("says so when the end is missing", async () => {
    await expect(decodeBuild(code(xml).slice(0, 200))).rejects.toThrow(/part of it is missing/);
  });

  it("lists the rare items, worn ones first, with the slot from the set in use", () => {
    const items = rareItems(xml);
    expect(items.map((i) => [i.name, i.baseName, i.slot, i.ilvl])).toEqual([["Test Visor", "Prophet Crown", "Helmet", 84], ["New Item", "Astral Plate", null, 86], ["A & B", "Small Cluster Jewel", null, 80]]);
    expect(classOf(items[2]!, loadIndex())).toBeNull();
  });
});

describe("which mods an item's lines came from", () => {
  it("takes the tier whose range holds the value, and sees a mod with two lines as one", () => {
    const r = read(HELMET);
    expect(r.unread).toEqual([]);
    expect(short(r)).toContain("prefix IncreasedLife T1");
    expect(short(r)).toContain("suffix ColdResistance T1");
    const both = r.mods.find((m) => m.text.includes("Stun and Block"))!;
    expect(both.text).toBe("18% increased Armour and Energy Shield and 9% increased Stun and Block Recovery");
    expect(both.side).toBe("prefix");
  });

  it("reads a line reworded in 3.30", () => {
    expect(read(HELMET).mods.some((m) => m.text === "+20% to Item Rarity" && m.pick !== null)).toBe(true);
  });

  it("splits a line that two mods add up to", () => {
    // More than any one mod gives, so it has to be the pure mod and the one with stun recovery.
    const r = read(HELMET.replace("18% increased Armour and Energy", "110% increased Armour and Energy"));
    expect(r.mods.filter((m) => m.text.includes("110% increased Armour and Energy Shield"))).toHaveLength(2);
    expect(r.unread).toEqual([]);
  });

  it("reads an item made inside Path of Building", () => {
    const r = read(MADE);
    expect(r.unread).toEqual([]);
    expect(r.mods.map((m) => m.pick?.group).sort()).toEqual(["ColdResistance", "FireResistance", "IncreasedLife"]);
  });

  it("goes by the values when the ids name a tier that no longer holds them", () => {
    const r = read(MADE.replace("IncreasedLife8", "IncreasedLife2"));
    expect(r.unread).toEqual([]);
    expect(r.mods.find((m) => m.pick?.group === "IncreasedLife")!.tier).toBe(read(MADE).mods.find((m) => m.pick?.group === "IncreasedLife")!.tier);
  });

  it("leaves a line it cannot explain, and still reads the rest", () => {
    const r = read(`${HELMET}\n12% increased Nonsense`);
    expect(r.unread).toEqual(["12% increased Nonsense"]);
    expect(short(r)).toContain("prefix IncreasedLife T1");
  });
});
