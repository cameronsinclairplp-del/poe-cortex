// Every state a craft can reach, and every move out of each, laid out in flat arrays for the solver.
//
// Rerolls lead to the same place whatever they are used on, so their odds are stored once and shared.

import { TargetError, type Model, type Move, type Outcomes } from "./model.ts";

/** BRIEF.md section 7. Above this the craft is refused, with the reason. */
export const MAX_STATES = 150_000;

export interface Table {
  to: Int32Array;
  chance: Float64Array;
  /** Used from more than one state. */
  shared: boolean;
}

/** What a move is, without where it leads. Many states share one. */
export type MoveKindRef = Omit<Move, "outcomes">;

export interface Graph {
  model: Model;
  codes: number[];
  index: Map<number, number>;
  finished: Uint8Array;
  /** State i's moves run from actFrom[i] up to actFrom[i + 1]. */
  actFrom: Int32Array;
  actMove: Int32Array;
  actTable: Int32Array;
  kinds: MoveKindRef[];
  tables: Table[];
}

export function buildGraph(
  model: Model,
  starts: readonly number[],
  onBatch?: (from: number, codes: readonly number[]) => void,
  limit = MAX_STATES,
): Graph {
  const codes: number[] = [];
  const index = new Map<number, number>();
  const visit = (code: number): number => {
    let i = index.get(code);
    if (i === undefined) {
      i = codes.length;
      if (i >= limit) {
        throw new TargetError(
          `This craft has more than ${limit.toLocaleString("en-AU")} item states, too many to solve here. Ask for fewer mods.`,
        );
      }
      index.set(code, i);
      codes.push(code);
    }
    return i;
  };
  for (const s of starts) visit(s);

  const tables: Table[] = [];
  const tableOf = new Map<Outcomes, number>();
  const kinds: MoveKindRef[] = [];
  const kindOf = new Map<string, number>();
  const actFrom: number[] = [0];
  const actMove: number[] = [];
  const actTable: number[] = [];
  let told = 0;
  const tell = (): void => {
    if (onBatch && codes.length > told) onBatch(told, codes.slice(told));
    told = codes.length;
  };

  for (let i = 0; i < codes.length; i++) {
    for (const m of model.moves(codes[i]!)) {
      let t = tableOf.get(m.outcomes);
      if (t === undefined) {
        t = tables.length;
        tableOf.set(m.outcomes, t);
        tables.push({ to: Int32Array.from(m.outcomes.to, visit), chance: Float64Array.from(m.outcomes.chances), shared: false });
      } else tables[t]!.shared = true;
      const key = `${m.kind}|${m.job ? JSON.stringify(m.job) : ""}|${m.variants.map((v) => v.id).join()}|${m.unconfirmed ?? ""}`;
      let k = kindOf.get(key);
      if (k === undefined) {
        k = kinds.length;
        kindOf.set(key, k);
        const { outcomes: _, ...rest } = m;
        kinds.push(rest);
      }
      actMove.push(k);
      actTable.push(t);
    }
    actFrom.push(actMove.length);
    if (codes.length - told >= 250) tell();
  }
  tell();
  return {
    model, codes, index, tables, kinds,
    finished: Uint8Array.from(codes, (c) => (model.finished(c) ? 1 : 0)),
    actFrom: Int32Array.from(actFrom),
    actMove: Int32Array.from(actMove),
    actTable: Int32Array.from(actTable),
  };
}
