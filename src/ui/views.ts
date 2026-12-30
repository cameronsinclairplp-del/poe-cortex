// What the item and target panels are given to draw.

export type Side = "prefix" | "suffix";
export type Slot = "wanted" | "junk" | "open" | "locked";

export interface ModView {
  side: Side;
  text: string;
  tier: number | null;
  standing: "wanted" | "junk" | "plain";
  flags?: readonly ("crafted" | "fractured" | "locked")[];
  /** Why no method here can roll it. */
  outOfReach?: string;
}

export interface ItemView {
  name: string;
  base: string;
  ilvl: number;
  rarity: "Normal" | "Magic" | "Rare";
  mods: readonly ModView[];
  prefixes: readonly Slot[];
  suffixes: readonly Slot[];
}

export interface TargetView {
  id: string;
  /** One mod, or the ones that can stand in for each other. */
  mods: readonly string[];
  /** How many of `mods` are needed when there is more than one. */
  need: number;
  /** null: the mods want different tiers, and their names say so. */
  minTier: number | null;
  met: boolean;
  overCap?: string;
}
