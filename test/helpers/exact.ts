// The exact best chance of finishing with a stash, for crafts small enough to put every count in the state.

import type { Graph } from "../../src/solver/graph.ts";
import type { Stash } from "../../src/solver/stash.ts";

/** The best chance there is: every move weighed from every state with every stash. No shared code. */
export function exactBest(g: Graph, stash: Stash, start = 0): number {
  const names = Object.keys(stash).filter((n) => stash[n]! > 0);
  const size = names.map((n) => stash[n]! + 1);
  const stride = size.map((_, k) => size.slice(0, k).reduce((a, b) => a * b, 1));
  const total = size.reduce((a, b) => a * b, 1);
  const N = g.codes.length;
  if (total * N > 60_000_000) throw new Error(`too big to work out: ${total} x ${N}`);
  // Every way to pay for every kind of move, as steps down through the counts.
  const pay = g.kinds.map((m) => m.variants.flatMap((v) => {
    const use = Object.entries(v.uses);
    return use.every(([n]) => names.includes(n)) ? [use.map(([n, many]) => [names.indexOf(n), many] as const)] : [];
  }));
  const P = new Float64Array(total * N);
  const left = names.map(() => 0);
  // Every move spends something, so a smaller number always comes first.
  for (let s = 0; s < total; s++) {
    let rest = s;
    size.forEach((z, k) => { left[k] = rest % z; rest = Math.floor(rest / z); });
    const tables = new Map<string, number>();
    for (let i = 0; i < N; i++) {
      if (g.finished[i]) { P[s * N + i] = 1; continue; }
      let best = 0;
      for (let a = g.actFrom[i]!; a < g.actFrom[i + 1]!; a++) {
        for (const ways of pay[g.actMove[a]!]!) {
          if (ways.some(([k, many]) => left[k]! < many)) continue;
          const after = s - ways.reduce((x, [k, many]) => x + many * stride[k]!, 0);
          const key = `${g.actTable[a]}|${after}`;
          let p = tables.get(key);
          if (p === undefined) {
            const t = g.tables[g.actTable[a]!]!;
            p = 0;
            for (let x = 0; x < t.to.length; x++) p += t.chance[x]! * P[after * N + t.to[x]!]!;
            tables.set(key, p);
          }
          if (p > best) best = p;
        }
      }
      P[s * N + i] = best;
    }
  }
  return P[(total - 1) * N + start]!;
}
