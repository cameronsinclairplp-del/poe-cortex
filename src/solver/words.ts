// Moves and mods in plain words, for the screen.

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
    this.#labels = model.options.map((o) => {
      const m = file.mods.find((x) => x.groups[0] === o.group && x.side === o.side && (!o.type || x.type === o.type) && x.text) ?? file.crafted_mods.find((x) => x.groups[0] === o.group && x.side === o.side);
      return m?.text ? shortText(m.text) : o.group;
    });
  }

  option(i: number): string {
    return this.#labels[i]!;
  }

  crafted(id: string): string {
    const m = this.#file.crafted_mods.find((x) => x.id === id);
    return m ? shortText(m.text) : id;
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
        if (job.does === "steer") return `Bench craft "${this.#file.crafted_mods.find((x) => x.id === v.id)?.text ?? v.id}"`;
        if (job.does === "filler") return `Fill a ${job.side} at the bench with ${this.crafted(v.id)}`;
        const group = this.#model.alike(job.option);
        if (group.length === 1) return `Bench craft ${this.option(group[0]!)}`;
        return `Bench craft ${list(group.map((i) => this.option(i)), "or")}, whichever is missing`;
      }
      default:
        return `Use ${/^[AEIOU]/.test(uses) ? "an" : "a"} ${uses}`;
    }
  }
}
