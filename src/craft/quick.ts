// Targets to start from: the plain asks of early maps, at tiers the base in hand can roll. They only
// fill in the picker. Nothing about the game rests on them.

import { familyKey, type Family } from "./families.ts";
import type { Must, Pick } from "./target.ts";

type Ask = [group: string, type: string];
interface Quick {
  name: string;
  /** One mod, or a few that any `need` of will do. */
  musts: { of: Ask[]; need: number }[];
}

const one = (group: string, type = group): Quick["musts"][number] => ({ of: [[group, type]], need: 1 });
const LIFE = one("IncreasedLife");
const TWO_RES = { of: ["FireResistance", "ColdResistance", "LightningResistance"].map((g): Ask => [g, g]), need: 2 };
const MINION_GEMS = one("IncreaseSpecificSocketedGemLevel", "GlobalIncreaseMinionSpellSkillGemLevel");

const QUICK: Quick[] = [
  { name: "Movement speed, life and any two resistances", musts: [one("MovementVelocity"), LIFE, TWO_RES] },
  { name: "Life and any two resistances", musts: [LIFE, TWO_RES] },
  { name: "Minion gem levels and life", musts: [MINION_GEMS, LIFE] },
  { name: "Minion damage and life", musts: [one("MinionDamage"), LIFE] },
  { name: "Minion damage, and minion attack and cast speed", musts: [one("WeaponCasterDamagePrefix", "MinionDamageOnWeapon"), one("MinionAttackSpeedAndCastSpeed")] },
  { name: "Minion gem levels, and minion attack and cast speed", musts: [MINION_GEMS, one("MinionAttackSpeedAndCastSpeed")] },
  { name: "Spell damage and cast speed", musts: [one("WeaponCasterDamagePrefix", "WeaponSpellDamage"), one("IncreasedCastSpeed")] },
  { name: "Life, and minion attack and cast speed", musts: [one("AbyssJewelLife"), one("MinionAttackSpeedAndCastSpeed", "MinionAttackAndCastSpeed")] },
];

const SHOWN = 3;

/** The best tier this item level rolls is a long shot. One below it is a craft for now. */
function pickAt(f: Family, ilvl: number): Pick | null {
  const can = f.tiers.filter((t) => t.level <= ilvl && t.weight > 0);
  const t = can[1] ?? can[0];
  return t ? { group: f.group, side: f.side, type: f.type, minTier: t.tier } : null;
}

/** The ones this base can roll, at most three. */
export function quickTargets(families: readonly Family[], ilvl: number): { name: string; musts: Must[] }[] {
  const find = ([group, type]: Ask): Pick | null => {
    const f = families.find((x) => x.from === "rolls" && familyKey(x) === familyKey({ group, side: x.side, type }));
    return f ? pickAt(f, ilvl) : null;
  };
  return QUICK.flatMap((q) => {
    const musts = q.musts.map((m): Must => ({ options: m.of.map(find).filter((p) => p !== null), need: m.need }));
    return musts.every((m, i) => m.options.length === q.musts[i]!.of.length) ? [{ name: q.name, musts }] : [];
  }).slice(0, SHOWN);
}
