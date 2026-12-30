import { describe, expect, it } from "vitest";
import { packState } from "../../src/stream/events.ts";
import { CORE_RADIUS, placeStates, shellRadius } from "../../src/swarm/layout.ts";

const at = (code: number, hash: number, maxMissing = 3): [number, number, number] => {
  const out = new Float32Array(3);
  placeStates(Uint32Array.of(code), Uint32Array.of(hash), maxMissing, out);
  return [out[0]!, out[1]!, out[2]!];
};
const len = (p: readonly number[]): number => Math.hypot(...p);
const base = { missing: 2, junkPrefixes: 1, junkSuffixes: 1, rarity: 2, lock: 0 } as const;

describe("swarm layout", () => {
  it("puts finished states in the core and each missing mod one shell out", () => {
    for (let h = 1; h < 2e9; h += 97_654_321) {
      expect(len(at(packState({ ...base, missing: 0 }), h))).toBeLessThanOrEqual(CORE_RADIUS + 1e-6);
      for (const missing of [1, 2, 3] as const) {
        const r = len(at(packState({ ...base, missing }), h));
        expect(Math.abs(r - shellRadius(missing, 3))).toBeLessThan(0.05);
      }
    }
    expect(shellRadius(3, 3)).toBeCloseTo(1);
    expect(shellRadius(1, 3)).toBeGreaterThan(CORE_RADIUS + 0.05);
  });

  it("puts the same state in the same place, and another craft's elsewhere", () => {
    expect(at(packState(base), 1234)).toEqual(at(packState(base), 1234));
    expect(at(packState(base), 1234)).not.toEqual(at(packState(base), 99_999_999));
  });

  it("points locked items up and items below rare down", () => {
    const y = (o: Partial<Parameters<typeof packState>[0]>): number => {
      let s = 0;
      for (let i = 1; i <= 200; i++) s += at(packState({ ...base, ...o }), Math.imul(i, 0x9e3779b1) >>> 0)[1];
      return s / 200;
    };
    expect(y({ lock: 1 })).toBeGreaterThan(y({}) + 0.2);
    expect(y({ rarity: 1 })).toBeLessThan(y({}) - 0.2);
  });
});
