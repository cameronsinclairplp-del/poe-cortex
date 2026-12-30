// Moves whose rule is not confirmed for 3.30 (docs/moves-3.30.md). Off unless switched on, and a
// route that uses one says so.
//
// A switch is offered only where one plain reading of the rule can be played out. Where two readings
// give different odds there is nothing sensible to switch on, so it waits for a check in game.

export type UnconfirmedId = "fractured-reroll" | "scour-rarity" | "add-under-lock" | "bench-magic" | "essence-any-base";

export interface Unconfirmed {
  /** null: no switch, and why. */
  id: UnconfirmedId | null;
  /** The number in docs/moves-3.30.md. */
  no: string;
  name: string;
  /** What Cortex takes the rule to be when it is on, or what has to be found out. */
  rule: string;
}

export const UNCONFIRMED: readonly Unconfirmed[] = [
  { id: "fractured-reroll", no: "21", name: "Rerolls on a fractured item", rule: "The fractured mod counts as one of the mods the reroll gives" },
  { id: "scour-rarity", no: "22", name: "Scouring that leaves a mod behind", rule: "The item keeps the rarity it had" },
  { id: "add-under-lock", no: "23", name: "Adding a mod to a locked item with room on the locked side", rule: "The new mod can land on either side" },
  { id: "bench-magic", no: "24", name: "Bench crafts on magic items", rule: "The craft goes on if its side is free, and the item stays magic" },
  { id: "essence-any-base", no: "5", name: "Essences whose mod the base or item level cannot roll", rule: "The essence puts its mod on anyway" },
  { id: null, no: "21", name: "Rerolls on a locked item", rule: "Waiting on whether the kept mods count towards the number a reroll gives" },
  { id: null, no: "Q3", name: "Locks for one or two mods", rule: "Waiting on which of three prefixes the one-mod lock protects" },
  { id: null, no: "Q4", name: "Bench rerolls of three mods and one mod", rule: "Waiting on whether the 8 Chaos reroll swaps the mod or its numbers" },
  { id: null, no: "6", name: "Essences on rune daggers and warstaves", rule: "Waiting on a source: the data lists none" },
];

export const nameOf = (id: UnconfirmedId): string => UNCONFIRMED.find((u) => u.id === id)!.name;
