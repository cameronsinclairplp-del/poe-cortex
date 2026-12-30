// What patch 3.30 changed in the data, pinned (docs/data-audit-3.30.md). The lock costs, the
// Orb of Chance swap and Essence of Trickery are in the official notes:
// https://www.pathofexile.com/forum/view-thread/4013680

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { buildPool, findBase } from "../../src/engine/pool.ts";
import type { PoolFile } from "../../src/engine/types.ts";
import { DATA_DIR, loadIndex, loadOtherMods, loadPoolFileByClass } from "../helpers/data.ts";

const CURRENCY = "Metadata/Items/Currency/";
const DIVINE = `${CURRENCY}CurrencyModValues`;
const SACRED = `${CURRENCY}CurrencyRerollDefences`;
const BLESSED = `${CURRENCY}CurrencyRerollImplicit`;
const EXALTED = `${CURRENCY}CurrencyAddModToRare`;
const CHANCE = `${CURRENCY}CurrencyUpgradeRandomly`;

const everyClass = (): PoolFile[] => loadIndex().classes.map((c) => loadPoolFileByClass(c.item_class));

/** The bench cost of the craft of this class whose mod text is `text`. */
function benchCost(file: PoolFile, text: string): Record<string, number> {
  const mod = file.crafted_mods.find((m) => m.text === text);
  if (!mod) throw new Error(`${file.item_class} has no bench craft "${text}"`);
  return file.bench.find((b) => b.actions.add_explicit_mod === mod.id)!.cost;
}

describe("3.30 data", () => {
  it("is the build of 28/12/2026 or later", () => {
    expect(Date.parse(loadIndex().generated)).toBeGreaterThanOrEqual(Date.parse("2026-12-28T00:00:00Z"));
  });

  it("no published mod text carries keyword markup", () => {
    const texts = everyClass().flatMap((f) => [
      ...[f.mods, f.crafted_mods, f.unveiled_mods, f.influence_mods].flatMap((list) => list.map((m) => m.text)),
      ...Object.values(f.implicit_mods).map((m) => m.text),
    ]);
    texts.push(...loadOtherMods().mods.map((m) => m.text));
    expect(texts.length).toBeGreaterThan(5000);
    expect(texts.filter((t) => /[[\]|]/.test(t))).toEqual([]);
  });

  it.each([
    ["Two Hand Axe", { [DIVINE]: 4, [SACRED]: 1 }],
    ["Body Armour", { [DIVINE]: 4, [BLESSED]: 4 }],
    ["Quiver", { [DIVINE]: 4, [BLESSED]: 4 }],
    ["Ring", { [DIVINE]: 4, [EXALTED]: 8 }],
  ])("lock costs on a %s", (itemClass, full) => {
    const file = loadPoolFileByClass(itemClass);
    for (const side of ["Prefix", "Suffix"]) {
      expect(benchCost(file, `1 ${side} Modifier cannot be changed`)).toEqual({ [DIVINE]: 1 });
      expect(benchCost(file, `2 ${side} Modifiers cannot be changed`)).toEqual({ [DIVINE]: 2 });
      expect(benchCost(file, `${side} Modifiers cannot be changed`)).toEqual(full);
    }
  });

  it("no bench craft that adds a mod costs Orbs of Chance any more", () => {
    for (const f of everyClass()) {
      expect(f.bench.filter((b) => b.actions.add_explicit_mod && CHANCE in b.cost), f.item_class).toEqual([]);
    }
  });

  it("Essence of Trickery is in, on belts only", () => {
    const has = everyClass().filter((f) => f.essences.some((e) => e.name === "Essence of Trickery"));
    expect(has.map((f) => f.item_class)).toEqual(["Belt"]);
  });
});

describe("abyss jewels", () => {
  const load = (): PoolFile => loadPoolFileByClass("AbyssJewel");

  it("has a class file with the five eye jewels and no essences", () => {
    expect(load().bases.map((b) => b.name).sort()).toEqual([
      "Assembled Eye Jewel",
      "Ghastly Eye Jewel",
      "Hypnotic Eye Jewel",
      "Murderous Eye Jewel",
      "Searching Eye Jewel",
    ]);
    expect(load().essences).toEqual([]);
  });

  // Counted from the raw mods.json of 28/12/2026 by a separate script, not by build-data.
  it("a Ghastly Eye at item level 86 has 66 prefixes and 53 suffixes, at their raw weights", () => {
    const { pool } = buildPool(load(), findBase(load(), "Ghastly Eye Jewel"), 86);
    const side = (s: string) => pool.filter((m) => m.side === s);
    const weight = (s: string) => side(s).reduce((t, m) => t + m.weight, 0);
    expect([side("prefix").length, side("suffix").length]).toEqual([66, 53]);
    expect([weight("prefix"), weight("suffix")]).toEqual([39525, 22100]);
  });

  it("gear files hold no abyss jewel mods", () => {
    for (const f of everyClass()) {
      if (f.item_class === "AbyssJewel") continue;
      expect(f.mods.filter((m) => m.spawn_weights.some((w) => w.weight > 0 && w.tag.startsWith("abyss_jewel"))), f.item_class).toEqual([]);
    }
  });
});

describe("prices", () => {
  it("the committed snapshot is the Covens league", () => {
    const snapshot = JSON.parse(readFileSync(resolve(DATA_DIR, "..", "prices", "Covens.json"), "utf8")) as { league: string; divine_chaos: number };
    expect(snapshot.league).toBe("Covens");
    expect(snapshot.divine_chaos).toBeGreaterThan(0);
  });
});
