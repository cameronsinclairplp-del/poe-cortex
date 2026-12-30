// Real moves on real items (BRIEF.md section 15, milestone 3). The two alteration readings are what
// confirm how many mods a magic item gets; the rest checks what each move may and may not touch.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";
import {
  alchemy, alteration, annul, augment, bareItem, benchOption, chaos, craft, essence, exalt, regal, removeCrafted, scour, transmute,
  type Held, type Workbench,
} from "../../src/engine/craft.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import { makeRng } from "../../src/engine/rng.ts";
import type { SimplePick } from "../../src/engine/types.ts";
import { ROOT, loadPoolFileFor } from "../helpers/data.ts";

function bench(baseName: string, ilvl = 86): Workbench {
  const file = loadPoolFileFor(baseName);
  const base = findBase(file, baseName);
  return { file, base, ilvl, pool: buildPool(file, base, ilvl) };
}

const has = (item: Held, p: SimplePick) => item.mods.some((m) => m.groups[0] === p.group && m.tier !== null && m.tier <= p.minTier);
const count = (item: Held, side: "prefix" | "suffix") => item.mods.filter((m) => m.side === side).length;
const ids = (item: Held, side: "prefix" | "suffix") => item.mods.filter((m) => m.side === side && !m.meta).map((m) => m.id).sort();

const plate = bench("Astral Plate");

describe("a magic item against Craft of Exile", () => {
  const { alteration: readings } = JSON.parse(readFileSync(resolve(ROOT, "test/parity/scenarios-3.30.json"), "utf8")) as {
    alteration: { id: string; base: string; ilvl: number; target: SimplePick[]; coe_p: number }[];
  };
  it.each(readings)("$id is within 5%", (r) => {
    const wb = bench(r.base, r.ilvl);
    const rng = makeRng(7);
    // The rarer reading is 1 in 1,325: 1.5 million rolls put its noise at 3%.
    const rolls = r.target.length > 1 ? 1_500_000 : 300_000;
    let item = transmute(wb, bareItem(), rng);
    let hits = 0;
    for (let i = 0; i < rolls; i++) {
      item = alteration(wb, item, rng);
      if (r.target.every((p) => has(item, p))) hits++;
    }
    const p = hits / rolls;
    process.stdout.write(`${r.id}: ours ${(p * 100).toFixed(4)}%, Craft of Exile ${(r.coe_p * 100).toFixed(4)}%\n`);
    expect(Math.abs(p - r.coe_p) / r.coe_p).toBeLessThanOrEqual(0.05);
  });
});

describe("what each move does", () => {
  const rng = makeRng(11);
  const rares = Array.from({ length: 300 }, () => alchemy(plate, bareItem(), rng));

  it("makes a magic item with one or two mods, never two on a side", () => {
    for (let i = 0; i < 500; i++) {
      const m = transmute(plate, bareItem(), rng);
      expect(m.rarity).toBe(1);
      expect(m.mods.length).toBeGreaterThanOrEqual(1);
      expect(count(m, "prefix")).toBeLessThanOrEqual(1);
      expect(count(m, "suffix")).toBeLessThanOrEqual(1);
    }
  });

  it("augments only a magic item with room, and regals keeping what was there", () => {
    const one = Array.from({ length: 50 }, () => transmute(plate, bareItem(), rng)).find((m) => m.mods.length === 1)!;
    const two = augment(plate, one, rng);
    expect(two.mods.length).toBe(2);
    expect(() => augment(plate, two, rng)).toThrow(/room/);
    const rare = regal(plate, two, rng);
    expect(rare.rarity).toBe(2);
    expect(rare.mods.length).toBe(3);
    expect(rare.mods.slice(0, 2)).toEqual(two.mods);
  });

  it("never leaves two mods of one group after an Exalted Orb", () => {
    for (const r of rares) {
      if (r.mods.length === 6) continue;
      const after = exalt(plate, r, rng);
      const groups = after.mods.map((m) => m.groups[0]);
      expect(new Set(groups).size).toBe(groups.length);
      expect(after.mods.length).toBe(r.mods.length + 1);
    }
  });

  it("keeps a fractured mod through annulment and chaos", () => {
    const start = structuredClone(rares[0]!);
    start.mods[0]!.fractured = true;
    const id = start.mods[0]!.id;
    for (let i = 0; i < 200; i++) {
      let item: Held = structuredClone(start);
      while (item.mods.length > 1) item = annul(plate, item, rng);
      expect(item.mods[0]!.id).toBe(id);
      expect(() => annul(plate, item, rng)).toThrow(/nothing/);
      expect(chaos(plate, start, rng).mods.some((m) => m.id === id && m.fractured)).toBe(true);
    }
  });

  it("forces the essence's mod, and rolls low essences from low mods only", () => {
    const greed = plate.file.essences.find((e) => e.name === "Deafening Essence of Greed")!;
    expect(essence(plate, bareItem(), greed, rng).mods.some((m) => m.id === greed.mod_id)).toBe(true);
    const whisper = plate.file.essences.find((e) => e.name === "Whispering Essence of Greed")!;
    for (let i = 0; i < 100; i++) {
      for (const m of essence(plate, bareItem(), whisper, rng).mods) {
        const level = plate.file.mods.find((x) => x.id === m.id)!.required_level;
        expect(level).toBeLessThanOrEqual(35);
      }
    }
    expect(() => essence(plate, rares[1]!, whisper, rng)).toThrow(/normal/);
    expect(essence(plate, rares[1]!, greed, rng).rarity).toBe(2);
  });
});

describe("the bench", () => {
  const rng = makeRng(23);
  const lockP = benchOption(plate, "StrMasterItemGenerationCannotChangePrefixesB");
  const multi = benchOption(plate, "StrIntMasterItemGenerationCanHaveMultipleCraftedMods");
  const life = benchOption(plate, "HelenaMasterIncreasedLife1");
  const withRoom = (p: number, s: number): Held => {
    for (;;) {
      const r = alchemy(plate, bareItem(), rng);
      if (count(r, "prefix") === p && count(r, "suffix") === s) return r;
    }
  };

  it("scours only the open side under a full lock, and takes the lock with it", () => {
    const r = withRoom(3, 1);
    const locked = craft(plate, r, lockP);
    expect(locked.mods.at(-1)!.side).toBe("suffix");
    const after = scour(plate, locked);
    expect(after.rarity).toBe(2);
    expect(ids(after, "prefix")).toEqual(ids(r, "prefix"));
    expect(count(after, "suffix")).toBe(0);
  });

  it("annuls only the open side under a full lock", () => {
    const r = withRoom(3, 2);
    for (let i = 0; i < 100; i++) expect(ids(annul(plate, craft(plate, r, lockP), rng), "prefix")).toEqual(ids(r, "prefix"));
  });

  it("takes one bench mod, or three with the multimod counted among them", () => {
    const r = withRoom(2, 2);
    expect(() => craft(plate, craft(plate, withRoom(3, 1), lockP), multi)).toThrow(/crafted/);
    const m = craft(plate, r, multi);
    const free = r.mods.some((x) => x.groups[0] === "IncreasedLife") ? null : craft(plate, m, life);
    if (free) {
      expect(free.mods.filter((x) => x.crafted).length).toBe(2);
      expect(removeCrafted(plate, free).mods).toEqual(r.mods);
    }
  });

  it("refuses a bench mod whose group is already there, or with no room", () => {
    let r = withRoom(2, 2);
    while (!r.mods.some((x) => x.groups[0] === "IncreasedLife")) r = withRoom(2, 2);
    expect(() => craft(plate, r, life)).toThrow(/group/);
    let full = withRoom(3, 1);
    while (full.mods.some((x) => x.groups[0] === "IncreasedLife")) full = withRoom(3, 1);
    expect(() => craft(plate, full, life)).toThrow(/room/);
  });

  // Craft of Exile's Advanced page: on an uninfluenced bow with its suffixes full, "cannot roll
  // attack modifiers" leaves only the gem level prefixes for an Exalted Orb.
  it("leaves only gem levels on a bow that cannot roll attack mods", () => {
    const bow = bench("Spine Bow");
    const noAttack = benchOption(bow, "IntMasterItemGenerationCannotRollAttackAffixes");
    const seen = new Set<string>();
    for (let i = 0; i < 4000; i++) {
      const r = alchemy(bow, bareItem(), rng);
      if (count(r, "suffix") !== 2 || count(r, "prefix") === 3 || r.mods.some((m) => /SocketedGem/.test(m.groups[0]!))) continue;
      seen.add(exalt(bow, craft(bow, r, noAttack), rng).mods.at(-1)!.groups[0]!);
    }
    expect(seen.size).toBeGreaterThan(0);
    for (const g of seen) expect(g).toMatch(/SocketedGem/);
  });
});
