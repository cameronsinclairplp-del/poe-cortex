// The inputs that go with the sample stream. Mod wording and tiers are the 3.30 data's own.
import type { Family } from "../craft/families.ts";
import type { ItemView, TargetView } from "../ui/views.ts";
import type { StashView } from "../ui/parts/stash.tsx";
import { SAMPLE_STASH } from "../stream/sample.ts";

export const SAMPLE_ITEM: ItemView = {
  name: "Sample rare",
  base: "Astral Plate",
  ilvl: 86,
  rarity: "Rare",
  prefixes: ["junk", "junk", "open"],
  suffixes: ["wanted", "junk", "open"],
  mods: [
    { side: "prefix", text: "+118 to maximum Life", tier: 5, standing: "junk" },
    { side: "prefix", text: "Reflects 18 Physical Damage to Melee Attackers", tier: 2, standing: "junk" },
    { side: "suffix", text: "+37% to Fire Resistance", tier: 3, standing: "wanted" },
    { side: "suffix", text: "+35 to Strength", tier: 4, standing: "junk" },
  ],
};

export const SAMPLE_TARGET: TargetView[] = [
  { id: "life", mods: ["Maximum life"], need: 1, minTier: 2, met: false },
  { id: "fire", mods: ["Fire resistance"], need: 1, minTier: 4, met: true },
  { id: "cold", mods: ["Cold resistance"], need: 1, minTier: 4, met: false },
];

export const sampleStash = (greedTypical: number | null): StashView[] => [
  { ingredient: "Deafening Essence of Greed", have: SAMPLE_STASH.greed, need: greedTypical },
  { ingredient: "Chaos Orb", have: SAMPLE_STASH.chaos, need: null },
];

const family = (side: "prefix" | "suffix", type: string, name: string, tiers: [string, number][], from: Family["from"] = "rolls"): Family => ({
  key: `${type}|${side}|${type}`, group: type, side, type, name, from,
  tiers: tiers.map(([text, level], i) => ({ id: type + i, tier: i + 1, text, level, weight: from === "rolls" ? 1000 : 0 })),
});
export const SAMPLE_FAMILIES: Family[] = [
  family("prefix", "IncreasedLife", "Maximum Life", [["+(175-189) to maximum Life", 86], ["+(160-174) to maximum Life", 81], ["+(145-159) to maximum Life", 73]]),
  family("suffix", "FireResistance", "Fire Resistance", [["+(46-48)% to Fire Resistance", 84], ["+(42-45)% to Fire Resistance", 72]]),
  family("suffix", "ColdResistance", "Cold Resistance", [["+(46-48)% to Cold Resistance", 84]]),
];
