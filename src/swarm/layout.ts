// Where each light sits (BRIEF.md section 9). Finished states are the core. Each shell out is one
// more wanted mod missing. The direction is what is in the way: junk prefixes and suffixes round
// the globe, locks to the top, items below rare to the bottom. Spread inside a group comes from a
// hash of the state, so a craft always makes the same shape.

import { unpackState } from "../stream/events.ts";

export const CORE_RADIUS = 0.24;
const FIRST_SHELL = 0.5;
const SHELL_DEPTH = 0.045;
const TAU = Math.PI * 2;

export function shellRadius(missing: number, maxMissing: number): number {
  if (maxMissing <= 1) return 1;
  return FIRST_SHELL + ((missing - 1) / (maxMissing - 1)) * (1 - FIRST_SHELL);
}

/** Three unrelated numbers in [0, 1) from one hash. */
function spread(hash: number): [number, number, number] {
  const mix = (h: number): number => {
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return (h ^ (h >>> 15)) >>> 0;
  };
  const a = mix(hash);
  const b = mix(a ^ 0x9e3779b9);
  const c = mix(b ^ 0x85ebca6b);
  return [a / 2 ** 32, b / 2 ** 32, c / 2 ** 32];
}

/** Writes x, y, z for each state into `out`, starting at state `from`. The globe has radius 1. */
export function placeStates(codes: Uint32Array, hashes: Uint32Array, maxMissing: number, out: Float32Array, from = 0): void {
  for (let i = 0; i < codes.length; i++) {
    const s = unpackState(codes[i]!);
    const [u, v, w] = spread(hashes[i]!);
    let r: number;
    let lon: number;
    let sinLat: number;
    if (s.missing === 0) {
      r = CORE_RADIUS * Math.cbrt(u);
      lon = v * TAU;
      sinLat = w * 2 - 1;
    } else {
      r = shellRadius(s.missing, maxMissing) - SHELL_DEPTH * w * w;
      // One sixteenth of the way round per mix of junk, with soft edges so the groups touch.
      const group = s.junkPrefixes * 4 + s.junkSuffixes;
      lon = ((group + 0.5 + (u - 0.5) * 1.25) / 16) * TAU;
      const band = s.lock > 0 ? [0.62, 0.99] : s.rarity === 2 ? [-0.58, 0.6] : s.rarity === 1 ? [-0.9, -0.62] : [-1, -0.92];
      sinLat = band[0]! + v * (band[1]! - band[0]!);
    }
    const flat = Math.sqrt(Math.max(0, 1 - sinLat * sinLat));
    const o = (from + i) * 3;
    out[o] = r * flat * Math.cos(lon);
    out[o + 1] = r * sinLat;
    out[o + 2] = r * flat * Math.sin(lon);
  }
}

const RARITY = ["Normal", "Magic", "Rare"] as const;
const LOCK = ["", ", prefixes locked", ", suffixes locked", ", both sides locked"] as const;

/** A state in words, for the label under the pointer. */
export function describeState(code: number): string {
  const s = unpackState(code);
  const n = (k: number, what: string): string => `${k} junk ${what}${k === 1 ? "" : "es"}`;
  const junk = [s.junkPrefixes > 0 ? n(s.junkPrefixes, "prefix") : "", s.junkSuffixes > 0 ? n(s.junkSuffixes, "suffix") : ""].filter(Boolean).join(", ");
  const head = s.missing === 0 ? "Finished" : `${RARITY[s.rarity]}, ${s.missing} wanted ${s.missing === 1 ? "mod" : "mods"} missing`;
  return `${head}${junk ? `, ${junk}` : ""}${LOCK[s.lock]}`;
}
