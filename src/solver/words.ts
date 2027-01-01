// Moves and mods in plain words, for the screen.

import { resonatorFor } from "../engine/fossil.ts";
import type { PoolFile } from "../engine/types.ts";
import type { MoveKindRef } from "./graph.ts";
import type { Model, Variant } from "./model.ts";

/** A mod's text without its numbers: "+(46-48)% to Fire Resistance" is "Fire Resistance". */
export function shortText(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .replace(/\(-?[\d.]+-+[\d.]+\)|-?\b\d+(\.\d+)?\b/g, "#")
        .replace(/^Adds # to # /, "added ")
        .replace(/^# to # Added /, "added ")
        .replace(/^[+-]?#%? (to |increased )?/, "")
        .replace(/ ?[+-]?#%?/g, "")
        .trim(),
    )
    .filter(Boolean)
    .join(" and ");
}

export const list = (names: readonly string[], join = "and"): string =>
  names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${join} ${names.at(-1)}`;

export class Words {
  readonly #file: PoolFile;
  readonly #model: Model;
  readonly #labels: string[];

  constructor(file: PoolFile, model: Model) {
    this.#file = file;
    this.#model = model;
    const short = model.options.map((o) => shortText(o.text));
    this.#labels = model.options.map((o, i) => {
      const twins = model.options.filter((_, k) => k !== i && short[k] === short[i]);
      if (twins.length === 0) return short[i]!;
      // Two mods with the same words: say what sets this one apart.
      if (twins.every((x) => x.side !== o.side)) return `${short[i]} (${o.side})`;
      const how = /increased/.test(o.text) ? "increased" : /reduced/.test(o.text) ? "reduced" : "flat";
      return `${short[i]} (${how})`;
    });
  }

  option(i: number): string {
    return this.#labels[i]!;
  }

  /** A bench craft in full, so its rank is plain: "+(29-35)% to Fire Resistance". */
  crafted(id: string): string {
    return this.#file.crafted_mods.find((x) => x.id === id)?.text.replace(/\n/g, " and ") ?? id;
  }

  /** What to do, as an instruction. */
  move(m: MoveKindRef, v: Variant): string {
    const uses = Object.keys(v.uses)[0]!;
    switch (m.kind) {
      case "spare-base":
        return "Start again on a spare base";
      case "scour":
        return "Use an Orb of Scouring";
      case "remove-crafted":
        return "Remove the crafted mods at the bench";
      case "bench": {
        const job = m.job!;
        if (job.does === "steer") return `Bench craft "${this.crafted(v.id)}"`;
        if (job.does === "filler") return `Fill a ${job.side} at the bench with ${this.crafted(v.id)}`;
        const group = this.#model.alike(job.option);
        const same = m.variants.filter((x) => JSON.stringify(x.uses) === JSON.stringify(v.uses)).map((x) => this.crafted(x.id));
        return `Bench craft ${list([...new Set(same)], "or")}${group.length > 1 ? ", whichever is missing" : ""}`;
      }
      case "fossil": {
        const fossils = v.id.split(" + ").map((n) => n.replace(/ Fossil$/, ""));
        return `Use a ${resonatorFor(fossils.length)} with ${fossils.length === 1 ? `${/^[AEIOU]/.test(fossils[0]!) ? "an" : "a"} ${fossils[0]} Fossil` : `${list(fossils)} Fossils`}`;
      }
      default:
        return `Use ${/^[AEIOU]/.test(uses) ? "an" : "a"} ${uses}`;
    }
  }
}
