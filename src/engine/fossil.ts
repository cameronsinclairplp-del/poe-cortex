// Fossils in a Chaotic Resonator: a chaos orb whose roll chances are bent by the fossils in it.
//
// Every number is from the data file. How they combine was read off Craft of Exile's 3.30
// calculator on 31/12/2026: boosts from different fossils add (10 and 6 make 16), one fossil's own
// boost and cut multiply (10 by 0.15 is 1.5), and a block always wins. docs/moves-3.30.md has it all.

import type { FossilRecord, PoolFile, PoolInfo } from "./types.ts";

/**
 * How many times likelier these fossils make a mod with these tags. 0 is never. A boost from one
 * fossil with a cut from another was not read: it follows from the two rules above.
 */
export function factor(fossils: readonly FossilRecord[], tags: readonly string[]): number {
  let more = 0;
  let less = 1;
  for (const f of fossils) {
    const up = f.positive_mod_weights.find((w) => tags.includes(w.tag));
    const down = f.negative_mod_weights.find((w) => tags.includes(w.tag));
    if (up) more += up.weight / 100;
    if (down) less *= down.weight / 100;
  }
  return (more === 0 ? 1 : more) * less;
}

/**
 * The fossils whose whole effect is on the roll chances. The rest do something else as well, such as
 * adding a mod nothing else can roll, or splitting the item, and none of that is worked out here.
 */
export const fossilsFor = (file: PoolFile): FossilRecord[] =>
  file.fossils.filter(
    (f) =>
      f.positive_mod_weights.length > 0 && f.added_mods.length === 0 && f.forced_mods.length === 0 && f.sell_price_mods.length === 0 &&
      !f.rolls_lucky && !f.mirrors && !f.changes_quality && f.corrupted_essence_chance === 0 && !("NoTagless" in f.descriptions),
  );

/** The data lists, for each fossil, the effects that cannot sit beside it. */
export function canShare(a: FossilRecord, b: FossilRecord): boolean {
  const bars = (x: FossilRecord, y: FossilRecord): boolean => Object.keys(y.descriptions).some((k) => k in x.blocked_descriptions);
  return a.id !== b.id && !bars(a, b) && !bars(b, a);
}

export const RESONATORS = ["Primitive Chaotic Resonator", "Potent Chaotic Resonator", "Powerful Chaotic Resonator", "Prime Chaotic Resonator"] as const;

/** The resonator with this many sockets. Every socket has to be filled. */
export function resonatorFor(fossils: number): string {
  const name = RESONATORS[fossils - 1];
  if (!name) throw new Error(`no resonator holds ${fossils} fossils`);
  return name;
}

/** The pool as these fossils leave it, in the same order. */
export function fossilPool(info: PoolInfo, file: PoolFile, fossils: readonly FossilRecord[]): PoolInfo {
  const pool = info.pool.flatMap((m) => {
    if (m.essenceOnly) return [m];
    const weight = m.weight * factor(fossils, file.mods[m.index]!.implicit_tags);
    return weight > 0 ? [{ ...m, weight }] : [];
  });
  return { ...info, pool };
}
