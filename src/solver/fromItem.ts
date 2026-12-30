// A parsed paste, turned into the plain item the moves and the states work on.
//
// Anything whose rules Cortex does not hold is refused here with the reason, not guessed at: a wrong
// pool gives wrong odds with nothing on screen to show it.

import { META_BY_STAT, craftedTier, type Held, type HeldMod } from "../engine/craft.ts";
import type { BaseRecord, OtherModsFile, PoolFile } from "../engine/types.ts";
import type { Item, ItemMod } from "../parse/types.ts";

export class CannotPlanError extends Error {}

/** These two only add implicits. The other six open their own list of mods, which is not modelled. */
const HARMLESS = new Set(["searing-exarch", "eater-of-worlds"]);

export function heldFromItem(item: Item, file: PoolFile, base: BaseRecord, otherMods?: OtherModsFile): Held {
  if (item.rarity === "unique") throw new CannotPlanError("Unique items cannot be crafted this way.");
  if (item.corrupted) throw new CannotPlanError("This item is corrupted, so crafting orbs no longer work on it.");
  if (item.mirrored) throw new CannotPlanError("This item is mirrored, so it cannot be changed.");
  const influence = item.influences.filter((i) => !HARMLESS.has(i));
  if (influence.length > 0) throw new CannotPlanError(`This item has ${influence.join(" and ")} influence. Influenced crafting is not in version 1.`);
  if (item.metamods.some((m) => "count" in m && m.count !== "all")) {
    throw new CannotPlanError("This item has a lock for one or two mods. What it protects is not confirmed for 3.30. Remove it at the bench first.");
  }

  const rarity = item.rarity === "rare" ? 2 : item.rarity === "magic" ? 1 : 0;
  return { rarity, mods: item.mods.map((m) => toHeld(m, file, base, otherMods)) };
}

function toHeld(m: ItemMod, file: PoolFile, base: BaseRecord, otherMods: OtherModsFile | undefined): HeldMod {
  const held: HeldMod = {
    id: m.modId ?? m.candidates?.[0] ?? m.name, side: m.side, groups: [], type: "", tier: m.ourTier,
    crafted: m.kind === "crafted" || m.flags.crafted, fractured: m.flags.fractured, meta: null,
  };
  const bench = file.crafted_mods.find((x) => x.id === held.id);
  if (bench && held.crafted) {
    const meta = bench.stats.map((s) => META_BY_STAT[s.id]).find((x) => x !== undefined) ?? null;
    return { ...held, groups: bench.groups, type: bench.type, tier: craftedTier({ file, base }, bench), meta };
  }
  const rec = [file.mods, file.unveiled_mods, file.influence_mods, otherMods?.mods ?? []].flatMap((list) => list.find((x) => x.id === held.id) ?? [])[0];
  return rec ? { ...held, groups: rec.groups, type: rec.type } : held;
}
