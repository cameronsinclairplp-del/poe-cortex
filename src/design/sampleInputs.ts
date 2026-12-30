// The inputs that go with the sample stream. Mod wording and tiers are the 3.30 data's own.
import type { PickerMod } from "../ui/parts/item.tsx";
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

export const SAMPLE_MODS: PickerMod[] = [
  { id: "l1", side: "prefix", text: "+(175-189) to maximum Life", tier: 1, weight: 1000 },
  { id: "l2", side: "prefix", text: "+(160-174) to maximum Life", tier: 2, weight: 1000 },
  { id: "l3", side: "prefix", text: "+(145-159) to maximum Life", tier: 3, weight: 1000 },
  { id: "f1", side: "suffix", text: "+(46-48)% to Fire Resistance", tier: 1, weight: 1000 },
  { id: "f2", side: "suffix", text: "+(42-45)% to Fire Resistance", tier: 2, weight: 1000 },
  { id: "c1", side: "suffix", text: "+(46-48)% to Cold Resistance", tier: 1, weight: 1000 },
  { id: "s1", side: "suffix", text: "+(51-55) to Strength", tier: 1, weight: 1000 },
];
