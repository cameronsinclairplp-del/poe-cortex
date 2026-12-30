// Currency names, copied from RePoE's base_items.json so they match the price file and the stash.

const PREFIX = "Metadata/Items/Currency/Currency";

const NAMES: Record<string, string> = {
  UpgradeToMagic: "Orb of Transmutation",
  RerollMagic: "Orb of Alteration",
  AddModToMagic: "Orb of Augmentation",
  UpgradeMagicToRare: "Regal Orb",
  UpgradeToRare: "Orb of Alchemy",
  RerollRare: "Chaos Orb",
  AddModToRare: "Exalted Orb",
  RemoveMod: "Orb of Annulment",
  ConvertToNormal: "Orb of Scouring",
  UpgradeRandomly: "Orb of Chance",
  ModValues: "Divine Orb",
  FlaskQuality: "Glassblower's Bauble",
  RerollSocketNumbers: "Jeweller's Orb",
  RerollSocketLinks: "Orb of Fusing",
  RerollSocketColours: "Chromatic Orb",
  Corrupt: "Vaal Orb",
  ArmourQuality: "Armourer's Scrap",
  RerollImplicit: "Blessed Orb",
  GemQuality: "Gemcutter's Prism",
  RerollDefences: "Sacred Orb",
};

export const ORBS = {
  transmutation: "Orb of Transmutation",
  alteration: "Orb of Alteration",
  augmentation: "Orb of Augmentation",
  regal: "Regal Orb",
  alchemy: "Orb of Alchemy",
  chaos: "Chaos Orb",
  exalted: "Exalted Orb",
  annulment: "Orb of Annulment",
  scouring: "Orb of Scouring",
} as const;

/** The name of a currency the bench charges, from its base item id. Throws on one it does not know. */
export function currencyName(id: string): string {
  const name = id.startsWith(PREFIX) ? NAMES[id.slice(PREFIX.length)] : undefined;
  if (!name) throw new Error(`Unknown currency ${id}`);
  return name;
}
