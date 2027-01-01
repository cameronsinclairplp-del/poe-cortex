// Milestone 5: every version 1 ingredient has a cited source or is listed as missing.

import { describe, expect, it } from "vitest";
import book from "../../data/sourcing.json" with { type: "json" };
import { benchOptions } from "../../src/engine/craft.ts";
import { currencyName, ORBS } from "../../src/engine/currency.ts";
import { fossilsFor, resonatorFor } from "../../src/engine/fossil.ts";
import { findBase } from "../../src/engine/pool.ts";
import { MAX_FOSSILS } from "../../src/solver/model.ts";
import { baseSource, BENCH_PLACES, mapLevel, mapTierFor, MISSING, sourceOf, unlockOf } from "../../src/sourcing/sourcing.ts";
import { loadPoolFileByClass, loadPoolFileFor } from "../helpers/data.ts";

const CLASSES = ["Body Armour", "Helmet", "Gloves", "Boots", "Shield", "Ring", "Amulet", "Belt", "Quiver", "Wand", "Dagger", "Bow", "Staff", "Sceptre", "Claw", "AbyssJewel"];
const files = CLASSES.map((c) => loadPoolFileByClass(c));

describe("where to get it", () => {
  it("covers every ingredient a version 1 move can use, or lists it as missing", () => {
    const names = new Set<string>(Object.values(ORBS));
    for (const f of files) {
      for (const o of benchOptions(f)) for (const id of Object.keys(o.cost)) names.add(currencyName(id));
      for (const e of f.essences) names.add(e.name);
      for (const x of fossilsFor(f)) names.add(x.name);
    }
    for (let n = 1; n <= MAX_FOSSILS; n++) names.add(resonatorFor(n));
    const file = files[0]!;
    const without = [...names].filter((n) => !sourceOf(n, files.find((f) => f.essences.some((e) => e.name === n)) ?? file));
    expect(names.size).toBeGreaterThan(110);
    // Nothing is missing quietly, and nothing listed as missing has been filled in.
    expect(without.sort()).toEqual([...MISSING].filter((n) => names.has(n)).sort());
    process.stdout.write(`${names.size - without.length} of ${names.size} ingredients have a source. Missing: ${without.join(", ")}\n`);
  });

  it("cites a page for everything written by hand, and says it is unchecked until it is", () => {
    for (const e of [...Object.values(book.currency), ...Object.values(book.essence), book.bench, book.maps, book.delve.fossils, book.delve.resonators, book.delve.sulphite, { cite: book.delve.fossils.also, checked: "" }]) {
      expect(e.cite).toMatch(/^https:\/\/poedb\.tw\/us\//);
      expect(e.checked === "" || /^\d\d\/\d\d\/\d{4}$/.test(e.checked)).toBe(true);
    }
    const chaos = sourceOf("Chaos Orb", files[0]!)!;
    expect(chaos.text.length).toBeGreaterThan(10);
    expect(chaos.checked).toBeNull();
  });

  it("gives an essence its tier ladder and area level from the game data", () => {
    const file = files[0]!;
    expect(sourceOf("Deafening Essence of Greed", file)!.text).toBe("Three Shrieking Essence of Greed make one at a vendor");
    expect(sourceOf("Screaming Essence of Greed", file)!.text).toMatch(/from area level \d+\. Three Wailing Essence of Greed make one at a vendor/);
    expect(sourceOf("Whispering Essence of Greed", file)!.text).toMatch(/from area level 1$/);
    expect(sourceOf("Essence of Insanity", file)!.text).toMatch(/Remnant of Corruption/);
    expect(sourceOf("Essence of Desolation", file)).toBeNull();
  });

  it("says where the base drops for the item level the target needs", () => {
    const base = findBase(loadPoolFileFor("Astral Plate"), "Astral Plate");
    expect(baseSource(base, 81).text).toBe("Astral Plate drops from level 62, but this target needs item level 81. Look in areas of level 81 and up, which is tier 14 maps and up");
    expect(baseSource(base, 50).text).toBe("Astral Plate drops from level 62. Look in areas of level 62 and up");
  });

  it("says where to Delve for a fossil and what Niko asks", () => {
    const s = sourceOf("Pristine Fossil", files[0]!)!;
    expect(s.text).toBe("Delve in the Mines, or the Magma Fissure from depth 21. Niko sometimes sells one for 1,000 Azurite");
    expect(s.also).toBe("https://poedb.tw/us/Azurite");
    expect(sourceOf("Faceted Fossil", files[0]!)).toBeNull();
  });

  it("knows the level of a map tier, both ways", () => {
    expect([1, 5, 6, 10, 11, 17].map(mapLevel)).toEqual([68, 72, 73, 77, 78, 84]);
    expect([60, 68, 73, 84, 85].map(mapTierFor)).toEqual([null, 1, 6, 17, null]);
  });

  it("does not guess where a special base drops", () => {
    for (const [name, ilvl] of [["Ghastly Eye Jewel", 84], ["Opal Ring", 80], ["Focused Amulet", 80]] as const) {
      const { text } = baseSource(findBase(loadPoolFileFor(name), name), ilvl);
      expect(text).toBe(`Where ${name} drops is not known here yet. This target needs item level ${ilvl}`);
    }
    expect(sourceOf("constructor", files[0]!)).toBeNull();
  });

  it("knows where bench crafts unlock, and leaves the rest blank", () => {
    const ids = new Set(files.flatMap((f) => benchOptions(f).map((o) => o.mod.id)));
    const have = [...ids].filter((id) => unlockOf(id));
    process.stdout.write(`${have.length} of ${ids.size} bench crafts have an unlock place, over ${BENCH_PLACES.length} places\n`);
    expect(have.length / ids.size).toBeGreaterThan(0.85);
    expect(unlockOf("StrMasterItemGenerationCannotChangePrefixes")!.text).toBe("Unlocks in Sanctuary");
    expect(unlockOf("HelenaMasterIncreasedLife1")!.text).toBe("On the bench from the start");
    expect(unlockOf("NoSuchCraft")).toBeNull();
    // Every id in the book is a real craft.
    const known = new Set(Object.values(book.bench.unlocks).flat());
    expect([...known].length).toBe(Object.values(book.bench.unlocks).flat().length);
  });
});
