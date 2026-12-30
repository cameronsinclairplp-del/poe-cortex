// The target as it is being put together: up to four must-haves, each one mod or any few of several.

import type { HeldMod } from "../engine/craft.ts";
import type { SimplePick, Target } from "../engine/types.ts";
import { MAX_OPTIONS, MAX_PICKS } from "../solver/model.ts";
import { familyKey, type Family } from "./families.ts";

export type Pick = Required<SimplePick>;

export interface Must {
  options: Pick[];
  /** How many of the options are needed. */
  need: number;
}

export const toTarget = (musts: readonly Must[]): Target =>
  musts.map((m) => (m.options.length === 1 ? m.options[0]! : { kOf: m.need, options: m.options }));

/** Whether a mod on the item does for this pick. The same test the solver makes. */
export const meets = (p: Pick, m: HeldMod): boolean =>
  m.side === p.side && m.groups.includes(p.group) && m.type === p.type && m.tier !== null && m.tier <= p.minTier;

const without = (musts: readonly Must[], group: string): Must[] =>
  musts.map((m) => ({ ...m, options: m.options.filter((o) => o.group !== group) }))
    .filter((m) => m.options.length > 0)
    .map((m) => ({ ...m, need: Math.min(m.need, m.options.length) }));

/**
 * Adds a mod as a new must-have, or as one that can stand in for those in `into`. An item holds one
 * mod of a group, so picking a group again moves it. The full list is left as it was.
 */
export function addPick(musts: readonly Must[], pick: Pick, into: number | null = null): Must[] {
  const at = musts.findIndex((m) => m.options.some((o) => o.group === pick.group));
  const same = at >= 0 && musts[at]!.options.find((o) => o.group === pick.group)!;
  // The same mod at another tier: change it where it stands.
  if (same && same.type === pick.type && same.side === pick.side && (into === null || into === at)) {
    return musts.map((m, i) => (i === at ? { ...m, options: m.options.map((o) => (o === same ? pick : o)) } : m));
  }
  const host = into === null ? null : musts[into];
  const rest = without(musts, pick.group);
  if (rest.reduce((n, m) => n + m.options.length, 0) >= MAX_OPTIONS) return [...musts];
  if (host) {
    const others = host.options.filter((o) => o.group !== pick.group);
    const i = rest.findIndex((m) => m.options.some((o) => others.some((x) => x.group === o.group)));
    if (i >= 0) return rest.map((m, k) => (k === i ? { ...m, options: [...m.options, pick] } : m));
  }
  return rest.length >= MAX_PICKS ? [...musts] : [...rest, { options: [pick], need: 1 }];
}

export const removePick = (musts: readonly Must[], group: string): Must[] => without(musts, group);

/** What is left of a target on another base: the mods it can roll too, at tiers it has. */
export function carryOver(musts: readonly Must[], families: readonly Family[]): Must[] {
  const known = new Map(families.map((f) => [f.key, f]));
  const kept = musts.map((m) => ({ ...m, options: m.options.filter((o) => known.has(familyKey(o))).map((o) => ({ ...o, minTier: Math.min(o.minTier, known.get(familyKey(o))!.tiers.length) })) }));
  return kept.filter((m) => m.options.length > 0).map((m) => ({ ...m, need: Math.min(m.need, m.options.length) }));
}
