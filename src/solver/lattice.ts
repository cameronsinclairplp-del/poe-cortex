// Exact odds for filling an item with random mods.
//
// A roll draws mods one at a time, weighted, with no group twice and a cap on each side. Following
// every order of every mod would be millions of paths, but two junk mods of equal weight behave the
// same, so a side is described by which wanted groups are on it and how many junk groups of each
// weight. That leaves hundreds of shapes a side, and the whole roll can be added up exactly.
//
// Nothing here is sampled: no seed, no noise, and rare hits are as sharp as common ones.

/** One shape a side can be in. */
export interface SideShape {
  /** Mods drawn onto this side. */
  n: number;
  /** Bit per wanted group present. */
  mask: number;
  junk: number;
  /** Weight that can no longer be drawn, because its group is on the item. */
  blocked: number;
  /** Bit per group on this side that the other side can roll too. */
  links: number;
  next: { to: number; weight: number; link: number }[];
}

export interface JunkClass {
  weight: number;
  /** How many groups have this weight. */
  count: number;
  /** Its bit, for a single group that the other side can roll too. No group comes twice on an item. */
  link?: number;
}

export function sideShapes(wanted: readonly { bit: number; weight: number; link?: number }[], junk: readonly JunkClass[], slots: number): SideShape[] {
  const shapes: SideShape[] = [];
  const index = new Map<string, number>();
  const used: number[][] = [];
  const add = (n: number, mask: number, counts: number[], blocked: number, junkN: number, links: number): number => {
    const key = `${mask}|${counts.join()}`;
    let at = index.get(key);
    if (at === undefined) {
      at = shapes.length;
      index.set(key, at);
      shapes.push({ n, mask, junk: junkN, blocked, links, next: [] });
      used.push(counts);
    }
    return at;
  };
  add(0, 0, junk.map(() => 0), 0, 0, 0);
  // Breadth first, so shapes come out in order of n.
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i]!;
    if (s.n >= slots) continue;
    for (const w of wanted) {
      if (s.mask & w.bit || w.weight <= 0) continue;
      const link = w.link ?? 0;
      s.next.push({ to: add(s.n + 1, s.mask | w.bit, used[i]!, s.blocked + w.weight, s.junk, s.links | link), weight: w.weight, link });
    }
    junk.forEach((c, k) => {
      const left = c.count - used[i]![k]!;
      if (left <= 0 || c.weight <= 0) return;
      const counts = used[i]!.slice();
      counts[k]!++;
      const link = c.link ?? 0;
      s.next.push({ to: add(s.n + 1, s.mask, counts, s.blocked + c.weight, s.junk + 1, s.links | link), weight: left * c.weight, link });
    });
  }
  return shapes;
}

export interface SideStart {
  shapes: SideShape[];
  /** Weight of everything that can still land on this side at the start. */
  total: number;
  /** Mods this side takes before it is full, after what is already on it. */
  room: number;
}

/** Weight this side loses to groups already on the other. */
const lost = (from: SideShape, links: number): number => (links === 0 ? 0 : from.next.reduce((a, x) => a + (x.link & links ? x.weight : 0), 0));

export interface FillResult {
  /** prefix mask, prefix junk, suffix mask, suffix junk, chance. */
  outcomes: { maskP: number; junkP: number; maskS: number; junkS: number; p: number }[];
}

/**
 * Draw until the item has the number of mods it was going to get. `already` is how many it starts
 * with (forced or kept), `counts` the [number, weight] list for the total.
 */
export function fill(prefix: SideStart, suffix: SideStart, counts: ReadonlyArray<readonly [number, number]>, already: number): FillResult {
  const P = prefix.shapes;
  const S = suffix.shapes;
  const J = S.length;
  const mass = new Float64Array(P.length * J);
  mass[0] = 1;
  const totalWeight = counts.reduce((a, [, w]) => a + w, 0);
  const most = Math.max(...counts.map(([n]) => n));
  /** Chance that the roll stops at exactly this many draws. */
  const stopAt: number[] = [];
  for (let t = 0; t <= Math.max(0, most - already); t++) {
    let q = 0;
    for (const [n, w] of counts) if (Math.max(n, already) - already === t) q += w / totalWeight;
    stopAt.push(q);
  }
  /** Chance it was going to stop at this many or later: what is left when nothing more can land. */
  const stopFrom = stopAt.map((_, t) => stopAt.slice(t).reduce((a, b) => a + b, 0));

  const out = new Map<number, number>();
  const emit = (i: number, j: number, p: number): void => {
    if (p <= 0) return;
    const a = P[i]!;
    const b = S[j]!;
    const key = ((a.mask * 4 + a.junk) * 256 + b.mask) * 4 + b.junk;
    out.set(key, (out.get(key) ?? 0) + p);
  };

  // Shapes are in order of n on both sides, so every cell is final before it is read.
  for (let t = 0; t < stopAt.length; t++) {
    for (let i = 0; i < P.length && P[i]!.n <= t; i++) {
      const a = P[i]!;
      if (a.n > prefix.room) continue;
      const openP = a.n < prefix.room;
      const plainP = openP ? prefix.total - a.blocked : 0;
      for (let j = 0; j < J; j++) {
        const b = S[j]!;
        if (b.n > t - a.n) break;
        if (b.n !== t - a.n || b.n > suffix.room) continue;
        const m = mass[i * J + j]!;
        if (m === 0) continue;
        const openS = b.n < suffix.room;
        const leftP = openP ? plainP - lost(a, b.links) : 0;
        const leftS = openS ? suffix.total - b.blocked - lost(b, a.links) : 0;
        const all = (openP && a.next.length ? leftP : 0) + (openS && b.next.length ? leftS : 0);
        if (all <= 1e-9 || t === stopAt.length - 1) {
          emit(i, j, m * stopFrom[t]!);
          continue;
        }
        emit(i, j, m * stopAt[t]!);
        const f = m / all;
        if (openP) for (const x of a.next) if (!(x.link & b.links)) mass[x.to * J + j]! += f * x.weight;
        if (openS) for (const x of b.next) if (!(x.link & a.links)) mass[i * J + x.to]! += f * x.weight;
      }
    }
  }
  const outcomes: FillResult["outcomes"] = [];
  for (const [key, p] of out) {
    const junkS = key % 4;
    const maskS = Math.floor(key / 4) % 256;
    const rest = Math.floor(key / 1024);
    outcomes.push({ maskP: Math.floor(rest / 4), junkP: rest % 4, maskS, junkS, p });
  }
  return { outcomes };
}

/**
 * Which junk is on a side, when all the state remembers is how many. Returns each possible amount of
 * blocked weight with its chance: `drawn` is the weight the junk was drawn by, `blocks` the weight it
 * takes out of the pool now, which differs when a bench mod has ruled some of the pool out.
 */
export function junkBlocks(classes: readonly { drawn: number; blocks: number; count: number }[], howMany: number): { blocked: number; p: number }[] {
  let layer = new Map<string, { used: number[]; blocked: number; p: number }>([["", { used: classes.map(() => 0), blocked: 0, p: 1 }]]);
  for (let k = 0; k < howMany; k++) {
    const nextLayer = new Map<string, { used: number[]; blocked: number; p: number }>();
    for (const s of layer.values()) {
      const left = classes.reduce((a, c, i) => a + (c.count - s.used[i]!) * c.drawn, 0);
      if (left <= 0) {
        nextLayer.set(`${s.used.join()}|end`, s);
        continue;
      }
      classes.forEach((c, i) => {
        const free = c.count - s.used[i]!;
        if (free <= 0 || c.drawn <= 0) return;
        const used = s.used.slice();
        used[i]!++;
        const key = used.join();
        const p = (s.p * free * c.drawn) / left;
        const seen = nextLayer.get(key);
        if (seen) seen.p += p;
        else nextLayer.set(key, { used, blocked: s.blocked + c.blocks, p });
      });
    }
    layer = nextLayer;
  }
  const byAmount = new Map<number, number>();
  for (const s of layer.values()) byAmount.set(s.blocked, (byAmount.get(s.blocked) ?? 0) + s.p);
  return [...byAmount].map(([blocked, p]) => ({ blocked, p }));
}
