// The milestone 3 check (BRIEF.md section 15): for every move the odds add to 1 within 1e-9, and
// doing the move to real items lands where the table says, within noise.
//
// Each case walks real items at random through the moves, so the start states are the ones a craft
// meets. Every step's outcome is counted against the table for the state it started from.

import { describe, expect, it } from "vitest";
import * as real from "../../src/engine/craft.ts";
import { buildPool, findBase } from "../../src/engine/pool.ts";
import { makeRng } from "../../src/engine/rng.ts";
import type { Target } from "../../src/engine/types.ts";
import { Model, type Move, type MoveKind, type Outcomes } from "../../src/solver/model.ts";
import { UNCONFIRMED, type UnconfirmedId } from "../../src/solver/unconfirmed.ts";
import { loadPoolFileFor } from "../helpers/data.ts";
import { perform } from "../helpers/perform.ts";

const STEPS = Number(process.env.STEPS ?? 200_000);

interface Case {
  name: string;
  base: string;
  ilvl: number;
  target: Target;
  /** Unconfirmed moves switched on. */
  allow?: UnconfirmedId[];
  /** Mods fractured on the item in hand, by group. */
  fractured?: string[];
}

const ALL = UNCONFIRMED.flatMap((u) => u.id ?? []);

const CASES: Case[] = [
  {
    name: "plate: life and any two of three resistances", base: "Astral Plate", ilvl: 86,
    target: [
      { group: "IncreasedLife", side: "prefix", minTier: 3 },
      { kOf: 2, options: [{ group: "FireResistance", minTier: 3 }, { group: "ColdResistance", minTier: 3 }, { group: "LightningResistance", minTier: 3 }] },
    ],
  },
  {
    name: "wand: a mod each side, with attack and caster mods about", base: "Imbued Wand", ilvl: 84,
    target: [{ group: "WeaponCasterDamagePrefix", type: "WeaponSpellDamage", minTier: 3 }, { group: "IncreasedCastSpeed", minTier: 3 }],
  },
  {
    name: "ghastly eye: life and minion speed", base: "Ghastly Eye Jewel", ilvl: 86,
    target: [{ group: "AbyssJewelLife", minTier: 2 }, { group: "MinionAttackSpeedAndCastSpeed", minTier: 1 }],
  },
  {
    name: "ring: three wanted mods", base: "Two-Stone Ring", ilvl: 80,
    target: [{ group: "IncreasedLife", minTier: 3 }, { group: "FireResistance", minTier: 3 }, { group: "ChaosResistance", minTier: 4 }],
  },
  {
    name: "wand: a mod only the bench gives", base: "Imbued Wand", ilvl: 84,
    target: [{ group: "WeaponCasterDamagePrefix", type: "WeaponSpellDamage", minTier: 3 }, { group: "SupportedByTrigger", type: "TriggerSocketedSpellOnSkillUse", minTier: 1 }],
  },
  {
    name: "boots: a bench mod in a group that also rolls", base: "Titan Greaves", ilvl: 84,
    target: [{ group: "MovementVelocity", type: "MovementVelocityAndCannotBeChilled", minTier: 2 }, { group: "IncreasedLife", minTier: 3 }],
  },
];

// The unconfirmed moves: the tables and the engine must at least hold to the same reading of the rule.
const UNCONFIRMED_CASES: Case[] = [
  { ...CASES[0]!, name: "plate, unconfirmed moves on", ilvl: 60, allow: ALL },
  { ...CASES[1]!, name: "wand, unconfirmed moves on", allow: ALL },
  { ...CASES[0]!, name: "plate with a wanted mod fractured", allow: ALL, fractured: ["FireResistance"] },
  { ...CASES[3]!, name: "ring with junk and a wanted mod fractured", allow: ALL, fractured: ["IncreasedMana", "IncreasedLife"] },
];

function setUp(c: Case) {
  const file = loadPoolFileFor(c.base);
  const base = findBase(file, c.base);
  const wb: real.Workbench = { file, base, ilvl: c.ilvl, pool: buildPool(file, base, c.ilvl) };
  const start: real.Held = {
    rarity: c.fractured ? 2 : 0,
    mods: (c.fractured ?? []).map((group) => {
      const m = wb.pool.pool.find((x) => x.group === group && !x.essenceOnly && x.tier! <= 3)!;
      return { id: m.id, side: m.side, groups: [m.group], type: m.type, tier: m.tier, crafted: false, fractured: true, meta: null };
    }),
  };
  return { wb, start, model: new Model({ file, base, ilvl: c.ilvl, target: c.target, start, allow: c.allow ?? [] }) };
}

describe.each([...CASES, ...UNCONFIRMED_CASES])("$name", (c) => {
  const { wb, start, model } = setUp(c);
  const rng = makeRng(Number(process.env.SEED ?? 5));

  it("odds add to 1, and real items land where the tables say", () => {
    interface Tally {
      /** How often each table was used. Expected counts are worked out from it once, at the end. */
      used: Map<Outcomes, number>;
      /** Where the real item went, by state. */
      seen: Map<number, number>;
    }
    const tally = new Map<string, Tally>();
    const movesOf = new Map<number, { all: Move[]; kinds: MoveKind[] }>();
    const at = new Map<Outcomes, Set<number>>();
    let steps = 0;
    let rows = 0;

    const look = (code: number): { all: Move[]; kinds: MoveKind[] } => {
      let m = movesOf.get(code);
      if (m) return m;
      const all = model.moves(code).filter((x) => x.kind !== "spare-base");
      for (const x of all) {
        // Plain checks: a call to expect for each of millions of chances takes longer than the test.
        const { chances, to } = x.outcomes;
        const sum = chances.reduce((a, b) => a + b, 0);
        if (Math.abs(sum - 1) >= 1e-9 || chances.some((p) => !(p > 0))) throw new Error(`${x.kind} from ${model.describe(code)}: chances add to ${sum}`);
        if (!at.has(x.outcomes)) at.set(x.outcomes, new Set(to));
        rows++;
      }
      movesOf.set(code, (m = { all, kinds: [...new Set(all.map((x) => x.kind))] }));
      return m;
    };

    while (steps < STEPS) {
      let item = start;
      let code = model.stateOf(item);
      if (!c.fractured && code !== model.fresh) throw new Error("a bare base is not the fresh state");
      for (let depth = 0; depth < 12; depth++) {
        const { all, kinds } = look(code);
        if (all.length === 0) break;
        // Even chance for each kind, so a long list of essences does not crowd out the rest.
        const kind = kinds[Math.floor(rng() * kinds.length)]!;
        const same = all.filter((m) => m.kind === kind);
        const move = same[Math.floor(rng() * same.length)]!;
        let next: real.Held;
        try {
          next = perform(wb, item, move, rng);
        } catch (e) {
          if (/no variant fits/.test(String(e))) break;
          // With both "cannot roll" mods on, the junk that is there can leave nothing to add. The
          // state does not know which junk that is; the table shares its chance over the rest.
          if (/no room/.test(String(e)) && /no-attack|no-caster/.test(model.describe(code))) break;
          throw new Error(`${move.kind} from ${model.describe(code)}: ${String(e)}`);
        }
        const to = model.stateOf(next);
        if (!at.get(move.outcomes)!.has(to)) throw new Error(`${move.kind}: ${model.describe(code)} went to ${model.describe(to)}, which the table does not have`);
        let t = tally.get(kind);
        if (!t) tally.set(kind, (t = { used: new Map(), seen: new Map() }));
        t.used.set(move.outcomes, (t.used.get(move.outcomes) ?? 0) + 1);
        t.seen.set(to, (t.seen.get(to) ?? 0) + 1);
        item = next;
        code = to;
        steps++;
      }
    }

    let worst = { z: 0, what: "" };
    let compared = 0;
    let squares = 0;
    for (const [kind, t] of tally) {
      const want = new Map<number, number>();
      for (const [o, n] of t.used) o.to.forEach((s, i) => want.set(s, (want.get(s) ?? 0) + n * o.chances[i]!));
      for (const [state, w] of want) {
        if (w < 25) continue;
        const got = t.seen.get(state) ?? 0;
        compared++;
        // Counts from many different tables: the variance is at most the expected count.
        const z = (got - w) / Math.sqrt(w);
        squares += z * z;
        if (Math.abs(z) > worst.z) worst = { z: Math.abs(z), what: `${kind} to ${model.describe(state)}, expected ${w.toFixed(1)}, saw ${got}` };
      }
    }
    const spread = squares / compared;
    process.stdout.write(
      `${c.name}: ${steps} moves, ${movesOf.size} states, ${rows} rows add to 1, ${compared} outcomes compared, spread ${spread.toFixed(2)}, worst ${worst.z.toFixed(2)} sigma (${worst.what})\n`,
    );
    expect(new Set(tally.keys()).size).toBeGreaterThanOrEqual(c.base.includes("Jewel") ? 9 : c.fractured ? 7 : 12);
    // A move that rests on an unconfirmed rule only ever shows when it was switched on.
    const marked = new Set([...movesOf.values()].flatMap((m) => m.all.flatMap((x) => x.unconfirmed ?? [])));
    if (!c.allow) expect([...marked]).toEqual([]);
    else expect(marked.size, [...marked].join()).toBeGreaterThanOrEqual(3);
    expect(compared).toBeGreaterThan(80);
    // Noise alone gives a spread of 1 or a little under. A table that is wrong by a bit everywhere
    // shows up here even when no single outcome stands out.
    expect(spread).toBeLessThan(1.25);
    // About a thousand comparisons, so 4.5 sigma by luck alone is under 1 in 100, and the seed is fixed.
    expect(worst.z, worst.what).toBeLessThan(4.5);
  }, 240_000);
});

// A reroll's table forgets nothing, so it must match draw for draw. Independent rolls, chi-squared.
describe.each([CASES[0]!, CASES[1]!, CASES[2]!])("rerolls on $base", (c) => {
  const { wb, model } = setUp(c);
  it.each(["alteration", "alchemy", "essence", "fossil"] as const)("%s matches the engine", (kind) => {
    const rng = makeRng(31);
    const start = kind === "alteration" ? real.transmute(wb, real.bareItem(), makeRng(1)) : kind === "fossil" ? real.alchemy(wb, real.bareItem(), makeRng(1)) : real.bareItem();
    const from = model.stateOf(start);
    const move = model.moves(from).filter((m) => m.kind === kind).at(-1);
    if (!move) return expect(c.base).toContain("Jewel"); // no essence works on an abyss jewel
    const seen = new Map<number, number>();
    const rolls = 200_000;
    for (let i = 0; i < rolls; i++) {
      const to = model.stateOf(perform(wb, start, move, rng));
      seen.set(to, (seen.get(to) ?? 0) + 1);
    }
    let chi = 0;
    let cells = 0;
    let restWant = 0;
    let restGot = 0;
    move.outcomes.to.forEach((s, i) => {
      const want = rolls * move.outcomes.chances[i]!;
      const got = seen.get(s) ?? 0;
      if (want < 10) {
        restWant += want;
        restGot += got;
        return;
      }
      chi += (got - want) ** 2 / want;
      cells++;
    });
    if (restWant >= 10) {
      chi += (restGot - restWant) ** 2 / restWant;
      cells++;
    }
    // Chi-squared as a z score (Wilson and Hilferty).
    const k = cells - 1;
    const z = (Math.cbrt(chi / k) - (1 - 2 / (9 * k))) / Math.sqrt(2 / (9 * k));
    process.stdout.write(`${c.base} ${kind}: ${cells} outcomes, chi-squared ${chi.toFixed(1)} on ${k}, z ${z.toFixed(2)}\n`);
    expect(z).toBeLessThan(4);
  });
});
