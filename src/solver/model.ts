// Item states and the odds of every move between them (BRIEF.md section 7, layer 2).
//
// A state remembers only what the target cares about: rarity, how each wanted mod stands, how much
// junk is on each side, and what the bench has put on. It is packed into one number. `moves(state)`
// gives every version 1 move the state allows, what each uses up, and the chance of each state it
// can lead to. All of it is worked out from roll weights; nothing is sampled.
//
// What a state forgets is which junk is on the item. The odds of the next mod depend on that a
// little, because a group that is already there cannot come again, so they are averaged over the junk
// the item is likely to hold. test/solver/tables.test.ts checks that against real items.
//
// Where each rule comes from, and which moves are left out and why: docs/moves-3.30.md.

import { benchOptions, craftedTier, essenceNeedsNormal, isPartialLock, MAGIC_COUNT_WEIGHTS, slotsPerSide, type BenchOption, type Held, type Meta } from "../engine/craft.ts";
import { currencyName, ORBS } from "../engine/currency.ts";
import { canShare, factor, fossilsFor, resonatorFor } from "../engine/fossil.ts";
import { ABYSS_JEWEL, buildPool } from "../engine/pool.ts";
import { AFFIX_COUNT_WEIGHTS, JEWEL_AFFIX_COUNT_WEIGHTS } from "../engine/roll.ts";
import type { BaseRecord, FossilRecord, PoolFile, SimplePick, Target } from "../engine/types.ts";
import type { BuilderId } from "../stream/events.ts";
import type { UnconfirmedId } from "./unconfirmed.ts";
import { fill, junkBlocks, sideShapes, type JunkClass, type SideShape } from "./lattice.ts";

export type Side = "prefix" | "suffix";

export type MoveKind =
  | "transmute" | "alteration" | "augment" | "regal" | "alchemy" | "chaos" | "essence" | "fossil"
  | "exalt" | "annul" | "scour" | "bench" | "remove-crafted" | "spare-base";

export const SPARE_BASE = "Spare base";

/** One way to pay for a move. Several bench mods that do the same job are variants of one move. */
export interface Variant {
  /** Bench mod id, essence id, the orb's name, or the fossils' names joined with a plus. */
  id: string;
  uses: Readonly<Record<string, number>>;
}

/** Where a move can lead. A reroll does not care what it is used on, so many states share one of these. */
export interface Outcomes {
  to: readonly number[];
  chances: readonly number[];
}

/** What a bench move puts on. */
export type BenchJob = { does: "wanted"; option: number } | { does: "filler"; side: Side } | { does: "steer"; meta: Meta };

export interface Move {
  kind: MoveKind;
  builder: BuilderId | "common";
  variants: readonly Variant[];
  job?: BenchJob;
  /** Set when the rule behind it is not confirmed for 3.30 and was switched on. */
  unconfirmed?: UnconfirmedId;
  /** States it can lead to, and the chance of each. The chances add to 1. */
  outcomes: Outcomes;
}

export interface ModelInput {
  file: PoolFile;
  base: BaseRecord;
  ilvl: number;
  target: Target;
  /** The item in hand, when there is one. Only its fractured mods matter here. */
  start?: Held;
  /** Unconfirmed moves switched on. */
  allow?: readonly UnconfirmedId[];
  /** Methods switched off. */
  methodsOff?: readonly BuilderId[];
  /** Bench mods not unlocked yet, by id. */
  benchLocked?: readonly string[];
  /** Ingredients not to use. Only the choice of fossils looks at this; costs rule out the rest. */
  off?: readonly string[];
  /** Fossils in the stash. The best mixes of these are always offered, whatever else is. */
  fossilsHeld?: readonly string[];
}

/** How a wanted mod stands. Below tier still holds its slot and blocks its group. */
const ABSENT = 0;
const LOW = 1;
const OK = 2;
const CRAFTED_LOW = 3;
const CRAFTED_OK = 4;
const FRACTURED_LOW = 5;
const FRACTURED_OK = 6;
const isOk = (s: number): boolean => s === OK || s === CRAFTED_OK || s === FRACTURED_OK;
const isCrafted = (s: number): boolean => s === CRAFTED_LOW || s === CRAFTED_OK;

const LOCK_P = 1;
const LOCK_S = 2;
const NO_ATTACK = 4;
const NO_CASTER = 8;
const MULTI = 16;
const META_BIT: Record<Meta, number> = {
  "prefixes-locked": LOCK_P, "suffixes-locked": LOCK_S, "no-attack": NO_ATTACK, "no-caster": NO_CASTER, multimod: MULTI,
};
const METAS = Object.keys(META_BIT) as Meta[];
/** The suffix lock is itself a prefix. Every other steering mod is a suffix. */
const metaSide = (bit: number): Side => (bit === LOCK_S ? "prefix" : "suffix");
const bits = (n: number): number => {
  let c = 0;
  for (let x = n; x; x &= x - 1) c++;
  return c;
};

export interface Option extends SimplePick {
  side: Side;
  /** Which pick it belongs to. */
  pick: number;
  /** The text of a mod it means, as this base rolls it. */
  text: string;
}

interface State {
  rarity: 0 | 1 | 2;
  /** 1 when this is the item in hand with its fractured mods, 0 for anything else. */
  own: 0 | 1;
  st: number[];
  /** Ordinary junk, by side. */
  jp: number;
  js: number;
  /** Bench mods nobody wants, by side. */
  cp: number;
  cs: number;
  meta: number;
}

/** The pool as one roll sees it: which mods the bench has ruled out, and how high it can roll. */
interface View {
  ok: number[];
  low: number[];
  junk: Record<Side, Map<string, number>>;
  junkTotal: Record<Side, number>;
}

interface PoolEntry {
  side: Side;
  group: string;
  level: number;
  weight: number;
  attack: boolean;
  caster: boolean;
  tags: readonly string[];
  option: number;
  good: boolean;
}

export class TargetError extends Error {}

export const MAX_PICKS = 4;
export const MAX_OPTIONS = 8;
/** Most fossils in one resonator. Niko sells no four-socket resonator, and it adds hundreds of mixes. */
export const MAX_FOSSILS = 3;
/** How many mixes of each size to keep, by each way of ranking them. */
const BEST_MIXES = 4;
/** How many mixes to build the next size up from. */
const MIXES_ON = 8;
/** How many of the likeliest by a rough score are scored exactly, for each way of ranking them. */
const SCORED = 12;
/** Junk weights this close count as one, in a rough score. */
const ROUGH = 1.6;
/** How much likelier a bigger mix has to be before it is worth naming. */
const WORTH_IT = 1.05;

export class Model {
  readonly options: readonly Option[];
  readonly target: Target;
  /** A normal, empty base. */
  readonly fresh: number;
  readonly ilvl: number;
  readonly itemClass: string;

  readonly #input: ModelInput;
  readonly #allow: ReadonlySet<UnconfirmedId>;
  readonly #entries: PoolEntry[] = [];
  readonly #views = new Map<string, View>();
  readonly #shapes = new Map<string, SideShape[]>();
  readonly #junkBlocks = new Map<string, { blocked: number; p: number }[]>();
  readonly #rerolls = new Map<string, Outcomes>();
  readonly #draws = new Map<string, Draw>();
  /** Options that cannot be told apart by any move are kept in order, which merges their states. */
  readonly #alike: number[][];
  readonly #wantedCrafts: Variant[][];
  readonly #fillers: Record<Side, { variants: Variant[]; groups: string[] } | null>;
  readonly #steers = new Map<Meta, Variant[]>();
  readonly #fixed: { st: number[]; junk: Record<Side, string[][]> } | null;
  readonly #needs: { k: number; options: number[] }[] = [];
  /** Sets of fossils worth putting in one resonator for this target. */
  readonly #mixes: readonly (readonly FossilRecord[])[];

  constructor(input: ModelInput) {
    const { file, base, ilvl, target } = input;
    this.#input = input;
    this.#allow = new Set(input.allow ?? []);
    this.target = target;
    this.ilvl = ilvl;
    this.itemClass = file.item_class;
    const odd = base.implicits.some((id) => file.implicit_mods[id]?.stats.some((x) => /^local_maximum_(prefixes|suffixes)_allowed/.test(x.id)));
    if (odd) throw new TargetError(`${base.name} holds an unusual number of mods, which version 1 does not work out.`);
    if (target.length === 0) throw new TargetError("Pick at least one mod.");
    if (target.length > MAX_PICKS) throw new TargetError(`Pick ${MAX_PICKS} mods at most.`);

    // Every level, so a tier the item level is too low for can still be recognised on the item.
    const all = buildPool(file, base, 1000).pool.filter((m) => !m.essenceOnly);
    const options: Option[] = [];
    target.forEach((pick, i) => {
      const list = "kOf" in pick ? pick.options : [pick];
      const k = "kOf" in pick ? pick.kOf : 1;
      if (!Number.isInteger(k) || k < 1 || k > list.length) throw new TargetError(`Asks for ${k} of ${list.length}, which is not a number of mods.`);
      const at: number[] = [];
      for (const o of list) {
        const like = all.filter((m) => m.group === o.group && (!o.side || m.side === o.side));
        // Mods that never roll: from an essence, or from the bench.
        const set = [...file.mods, ...file.crafted_mods.filter((m) => m.groups.length === 1)].filter((m) => m.groups[0] === o.group && (!o.side || m.side === o.side));
        const sides = new Set((like.length === 0 ? set : like).map((m) => m.side));
        if (sides.size === 0) throw new TargetError(`${o.group} cannot be on this base.`);
        if (sides.size > 1) throw new TargetError(`${o.group} can be a prefix or a suffix here. Say which.`);
        const types = new Set(like.map((m) => m.type));
        if (!o.type && types.size > 1) throw new TargetError(`${o.group} covers ${types.size} different stats here. Say which.`);
        if (options.some((x) => x.group === o.group)) throw new TargetError(`${o.group} is picked twice. An item holds one mod of a group.`);
        if (!Number.isInteger(o.minTier) || o.minTier < 1) throw new TargetError(`${o.group} asks for tier ${o.minTier}. Tier 1 is the best there is.`);
        const side = [...sides][0]!;
        const type = o.type ?? (types.size === 1 ? [...types][0]! : undefined);
        at.push(options.length);
        options.push({ ...o, side, pick: i, text: (type && like.some((m) => m.type === type) ? file.mods[like.find((m) => m.type === type)!.index]! : (set.find((m) => m.type === type) ?? set[0]))?.text ?? o.group, ...(type ? { type } : {}) });
      }
      this.#needs.push({ k, options: at });
    });
    if (options.length > MAX_OPTIONS) throw new TargetError(`That names ${options.length} mods. ${MAX_OPTIONS} is the most.`);
    this.options = options;
    for (const side of ["prefix", "suffix"] as const) {
      // Fewest that must be on this side, however the choices fall.
      const must = this.#needs.reduce((a, n) => a + Math.max(0, n.k - n.options.filter((i) => options[i]!.side !== side).length), 0);
      const slots = slotsPerSide(this.itemClass, 2);
      if (must > slots) throw new TargetError(`That asks for ${must} ${side === "prefix" ? "prefixes" : "suffixes"}. This item holds ${slots}.`);
    }

    for (const m of all) {
      const tags = file.mods[m.index]!.implicit_tags;
      const option = options.findIndex((o) => o.group === m.group && o.side === m.side);
      this.#entries.push({
        side: m.side, group: m.group, level: m.level, weight: m.weight, attack: tags.includes("attack"), caster: tags.includes("caster"), tags,
        option, good: option >= 0 && this.#reaches(options[option]!, m.type, m.tier),
      });
    }

    const lockedCrafts = new Set(input.benchLocked ?? []);
    const bench = benchOptions(file).filter((o) => !lockedCrafts.has(o.mod.id) && o.mod.required_level <= ilvl && !isPartialLock(o.mod));
    this.#wantedCrafts = options.map((o) =>
      bench
        .filter((b) => !b.meta && b.mod.groups.length === 1 && b.mod.groups[0] === o.group && b.mod.side === o.side && this.#reaches(o, b.mod.type, craftedTier({ file, base }, b.mod)))
        .map(toVariant),
    );
    this.#fillers = { prefix: this.#fillerFor("prefix", bench), suffix: this.#fillerFor("suffix", bench) };
    for (const b of bench) if (b.meta) this.#steers.set(b.meta, [...(this.#steers.get(b.meta) ?? []), toVariant(b)]);

    this.#fixed = this.#readFixed(input.start);
    this.#mixes = (input.methodsOff ?? []).includes("fossil") ? [] : this.#chooseMixes();
    this.#alike = this.#findAlike();
    this.fresh = this.#pack({ rarity: 0, own: 0, st: options.map(() => ABSENT), jp: 0, js: 0, cp: 0, cs: 0, meta: 0 });
  }

  // -------------------------------------------------------------------------
  // Reading a state
  // -------------------------------------------------------------------------

  /** How many wanted mods the whole target asks for. */
  get wanted(): number {
    return this.#needs.reduce((a, n) => a + n.k, 0);
  }

  /** The groups `progress` reports, by option. */
  alike(option: number): readonly number[] {
    return this.#alike.find((g) => g.includes(option))!;
  }

  /** Wanted mods still to come. 0 is finished. */
  missing(code: number): number {
    const { st } = this.#unpack(code);
    return this.#needs.reduce((a, n) => a + Math.max(0, n.k - n.options.filter((i) => isOk(st[i]!)).length), 0);
  }

  /**
   * Wanted mods in groups that no move can tell apart, with how many of each group are on the item.
   * A state holds only that count for a group, so nothing may name one of its mods as being there.
   */
  progress(code: number): { options: readonly number[]; on: number }[] {
    const { st } = this.#unpack(code);
    return this.#alike.map((g) => ({ options: g, on: g.filter((i) => isOk(st[i]!)).length }));
  }

  finished(code: number): boolean {
    return this.missing(code) === 0;
  }

  /** Mods in the way: prefixes times ten, plus suffixes. */
  junk(code: number): number {
    const s = this.#unpack(code);
    const bad = (side: Side): number => this.#taken(s, side) - this.options.filter((o, i) => o.side === side && isOk(s.st[i]!)).length;
    return bad("prefix") * 10 + bad("suffix");
  }

  /** What a player can count on the item, beyond the wanted mods it has. */
  seen(code: number): { roomPrefix: number; roomSuffix: number; badPrefix: number; badSuffix: number; low: number; bench: number } {
    const s = this.#unpack(code);
    const bad = this.junk(code);
    return {
      roomPrefix: this.#room(s, "prefix"), roomSuffix: this.#room(s, "suffix"),
      badPrefix: Math.floor(bad / 10), badSuffix: bad % 10,
      // Too low a tier, in the way of a mod that is still needed.
      low: this.#needs.reduce((a, n) => {
        const met = n.options.filter((i) => isOk(s.st[i]!)).length >= n.k;
        return met ? a : a + n.options.filter((i) => s.st[i] !== ABSENT && !isOk(s.st[i]!)).length;
      }, 0),
      bench: this.#craftedCount(s),
    };
  }

  rarity(code: number): 0 | 1 | 2 {
    return this.#unpack(code).rarity;
  }

  /** 0 none, 1 prefixes locked, 2 suffixes locked, 3 both. */
  lock(code: number): number {
    return this.#unpack(code).meta & 3;
  }

  /** For tests and error messages. The screen has its own words. */
  describe(code: number): string {
    const s = this.#unpack(code);
    const names = ["absent", "low", "ok", "crafted low", "crafted ok", "fractured low", "fractured ok"];
    const wanted = this.options.map((o, i) => `${o.group} ${names[s.st[i]!]}`).join(", ");
    const metas = METAS.filter((m) => s.meta & META_BIT[m]).join("+");
    return `${["normal", "magic", "rare"][s.rarity]}${s.own ? " (own)" : ""}: ${wanted}; junk ${s.jp}+${s.js}, bench ${s.cp}+${s.cs}${metas ? `, ${metas}` : ""}`;
  }

  /** The state a real item is in. */
  stateOf(item: Held): number {
    const s: State = { rarity: item.rarity, own: item.mods.some((m) => m.fractured) ? 1 : 0, st: this.options.map(() => ABSENT), jp: 0, js: 0, cp: 0, cs: 0, meta: 0 };
    for (const m of item.mods) {
      if (m.meta) {
        s.meta |= META_BIT[m.meta];
        continue;
      }
      const i = this.options.findIndex((o) => o.side === m.side && m.groups.includes(o.group));
      if (i >= 0 && s.st[i] === ABSENT) {
        const good = this.#reaches(this.options[i]!, m.type, m.tier);
        s.st[i] = m.fractured ? (good ? FRACTURED_OK : FRACTURED_LOW) : m.crafted ? (good ? CRAFTED_OK : CRAFTED_LOW) : good ? OK : LOW;
      } else if (m.fractured) continue; // counted once, in #fixed
      else if (m.side === "prefix") m.crafted ? s.cp++ : s.jp++;
      else m.crafted ? s.cs++ : s.js++;
    }
    return this.#pack(s);
  }

  // -------------------------------------------------------------------------
  // Moves
  // -------------------------------------------------------------------------

  /** Every move this state allows. A finished item has none: stop there. */
  moves(code: number): Move[] {
    if (this.finished(code)) return [];
    const off = this.#input.methodsOff ?? [];
    const all = this.#allMoves(code);
    return off.length === 0 ? all : all.filter((m) => m.builder === "common" || !off.includes(m.builder));
  }

  #allMoves(code: number): Move[] {
    const s = this.#unpack(code);
    const out: Move[] = [];
    const orb = (kind: MoveKind, builder: Move["builder"], name: string, to: Outcomes | null, unconfirmed?: UnconfirmedId | null): void => {
      if (unconfirmed && !this.#allow.has(unconfirmed)) return;
      if (to && to.to.length > 0) out.push(move(kind, builder, [{ id: name, uses: { [name]: 1 } }], to, undefined, unconfirmed ?? undefined));
    };
    const jewel = this.itemClass === ABYSS_JEWEL;
    const steered = s.meta !== 0;
    const locked = (s.meta & (LOCK_P | LOCK_S)) !== 0;

    if (s.rarity === 0) {
      orb("transmute", "magic", ORBS.transmutation, this.#reroll(1));
      orb("alchemy", "chaos", ORBS.alchemy, this.#reroll(2));
    }
    // How a reroll counts mods it has to keep is not confirmed. A full lock keeps junk that a state
    // does not name, so that one is never offered.                                       // VERIFY 21
    const own = s.own ? "fractured-reroll" : null;
    const again = (rarity: 1 | 2): Outcomes | null => (s.own && !this.#allow.has("fractured-reroll") ? null : this.#reroll(rarity, undefined, s.own));
    if (s.rarity === 1 && !locked) orb("alteration", "magic", ORBS.alteration, again(1), own);
    if (s.rarity === 2 && !locked) orb("chaos", "chaos", ORBS.chaos, again(2), own);
    if (!jewel && s.rarity !== 1 && !steered && (!s.own || this.#allow.has("fractured-reroll"))) out.push(...this.#essences(s.rarity === 0, s.own));

    // A resonator ignores a steering bench mod, so using one there only wastes the craft.
    if (s.rarity === 2 && !steered && (!s.own || this.#allow.has("fractured-reroll"))) {
      for (const mix of this.#mixes) {
        const to = this.#reroll(2, undefined, s.own, mix);
        if (to.to.length > 0) out.push(move("fossil", "fossil", [mixVariant(mix)], to, undefined, own ?? undefined));
      }
    }

    // Whether a full lock also stops a new mod landing on its side is not confirmed.     // VERIFY 23
    const adds = (rarity: 1 | 2): UnconfirmedId | null =>
      (s.meta & LOCK_P && this.#room(s, "prefix", rarity) > 0) || (s.meta & LOCK_S && this.#room(s, "suffix", rarity) > 0) ? "add-under-lock" : null;
    if (s.rarity === 1) {
      orb("augment", "magic", ORBS.augmentation, this.#addOne(s, 1), adds(1));
      orb("regal", "magic", ORBS.regal, this.#addOne(s, 2), adds(2));
    }
    if (s.rarity === 2) orb("exalt", "exalt", ORBS.exalted, this.#addOne(s, 2), adds(2));
    if (s.rarity > 0) {
      orb("annul", "exalt", ORBS.annulment, this.#annul(s));
      const cleared = this.#scour(s);
      if (cleared) orb("scour", "common", ORBS.scouring, cleared.to, cleared.sure ? null : "scour-rarity");
      if (s.rarity === 2 || this.#allow.has("bench-magic")) out.push(...this.#bench(s)); // VERIFY 24 for anything but a rare
      if (this.#craftedCount(s) > 0) {
        const bare: State = { ...s, st: s.st.map((x) => (isCrafted(x) ? ABSENT : x)), cp: 0, cs: 0, meta: 0 };
        orb("remove-crafted", "common", ORBS.scouring, sure(this.#pack(bare)));
      }
    }
    if (code !== this.fresh) orb("spare-base", "common", SPARE_BASE, sure(this.fresh));
    return out;
  }

  #craftedCount(s: State): number {
    return s.st.filter(isCrafted).length + s.cp + s.cs + bits(s.meta);
  }

  /** Mods on a side. */
  #taken(s: State, side: Side): number {
    let n = side === "prefix" ? s.jp + s.cp : s.js + s.cs;
    this.options.forEach((o, i) => {
      if (o.side === side && s.st[i] !== ABSENT) n++;
    });
    for (let b = 1; b <= MULTI; b <<= 1) if (s.meta & b && metaSide(b) === side) n++;
    if (s.own && this.#fixed) n += this.#fixed.junk[side].length;
    return n;
  }

  #room(s: State, side: Side, rarity: 1 | 2 = s.rarity === 1 ? 1 : 2): number {
    return slotsPerSide(this.itemClass, rarity) - this.#taken(s, side);
  }

  #annul(s: State): Outcomes | null {
    const safeP = (s.meta & LOCK_P) !== 0;
    const safeS = (s.meta & LOCK_S) !== 0;
    const safe = (side: Side): boolean => (side === "prefix" ? safeP : safeS);
    const goes: [State, number][] = [];
    this.options.forEach((o, i) => {
      const x = s.st[i]!;
      if (x === ABSENT || x >= FRACTURED_LOW || safe(o.side)) return;
      const st = s.st.slice();
      st[i] = ABSENT;
      goes.push([{ ...s, st }, 1]);
    });
    if (!safeP) {
      if (s.jp) goes.push([{ ...s, jp: s.jp - 1 }, s.jp]);
      if (s.cp) goes.push([{ ...s, cp: s.cp - 1 }, s.cp]);
    }
    if (!safeS) {
      if (s.js) goes.push([{ ...s, js: s.js - 1 }, s.js]);
      if (s.cs) goes.push([{ ...s, cs: s.cs - 1 }, s.cs]);
    }
    for (let b = 1; b <= MULTI; b <<= 1) if (s.meta & b && !safe(metaSide(b))) goes.push([{ ...s, meta: s.meta & ~b }, 1]);
    const n = goes.reduce((a, [, w]) => a + w, 0);
    return n === 0 ? null : this.#collect(goes.map(([x, w]) => [this.#pack(x), w / n]));
  }

  /** What a scour leaves. Not `sure` when it rests on the item keeping its rarity.      // VERIFY 22 */
  #scour(s: State): { to: Outcomes; sure: boolean } | null {
    const lockP = (s.meta & LOCK_P) !== 0;
    const lockS = (s.meta & LOCK_S) !== 0;
    if (lockP && lockS) return null;
    if (!lockP && !lockS && !s.own) return { to: sure(this.fresh), sure: true };
    const keeps = (side: Side): boolean => (side === "prefix" ? lockP : lockS);
    let meta = 0;
    for (let b = 1; b <= MULTI; b <<= 1) if (s.meta & b && keeps(metaSide(b))) meta |= b;
    const left: State = {
      ...s, meta, st: s.st.map((x, i) => (keeps(this.options[i]!.side) || x >= FRACTURED_LOW ? x : ABSENT)),
      jp: lockP ? s.jp : 0, cp: lockP ? s.cp : 0, js: lockS ? s.js : 0, cs: lockS ? s.cs : 0,
    };
    // Two or more mods on one side can only be a rare item, so there its rarity is not in doubt.
    const side: Side = lockP ? "prefix" : "suffix";
    const plain = !s.own && s.rarity === 2 && this.#taken(s, side) >= 2;
    // A lock with nothing behind it goes too, and that leaves a plain normal item.
    const bare = !s.own && this.#taken(left, "prefix") + this.#taken(left, "suffix") === 0;
    return { to: sure(bare ? this.fresh : this.#pack(left)), sure: plain };
  }

  #bench(s: State): Move[] {
    const out: Move[] = [];
    if (this.#craftedCount(s) >= (s.meta & MULTI ? 3 : 1)) return out;
    const put = (variants: readonly Variant[], job: BenchJob, next: State): void => {
      if (variants.length > 0) out.push(move("bench", "bench", variants, sure(this.#pack(next)), job, s.rarity === 2 ? undefined : "bench-magic"));
    };
    const room = { prefix: this.#room(s, "prefix") > 0, suffix: this.#room(s, "suffix") > 0 };
    for (const group of this.#alike) {
      const i = group.find((x) => s.st[x] === ABSENT);
      if (i === undefined || !room[this.options[i]!.side]) continue;
      const st = s.st.slice();
      st[i] = CRAFTED_OK;
      put(group.flatMap((x) => this.#wantedCrafts[x]!), { does: "wanted", option: i }, { ...s, st });
    }
    for (const side of ["prefix", "suffix"] as const) {
      const f = this.#fillers[side];
      const there = side === "prefix" ? s.cp : s.cs;
      // Filling a side only helps when the other still has room for what comes next.
      if (!f || !room[side] || there > 0) continue;
      put(f.variants, { does: "filler", side }, side === "prefix" ? { ...s, cp: 1 } : { ...s, cs: 1 });
    }
    const steer = (meta: Meta): void => {
      const bit = META_BIT[meta];
      if (s.meta & bit || !room[metaSide(bit)]) return;
      put(this.#steers.get(meta) ?? [], { does: "steer", meta }, { ...s, meta: s.meta | bit });
    };
    const good = (side: Side): boolean => this.options.some((o, i) => o.side === side && isOk(s.st[i]!));
    // A lock with nothing wanted behind it is never worth its cost.
    if (good("prefix")) steer("prefixes-locked");
    if (good("suffix")) steer("suffixes-locked");
    steer("multimod");
    if (this.#entries.some((e) => e.attack && e.level <= this.ilvl)) steer("no-attack");
    if (this.#entries.some((e) => e.caster && e.level <= this.ilvl)) steer("no-caster");
    return out;
  }

  // -------------------------------------------------------------------------
  // One more random mod: augmentation, regal, exalted
  // -------------------------------------------------------------------------

  #addOne(s: State, rarity: 1 | 2): Outcomes | null {
    const openP = this.#room(s, "prefix", rarity) > 0;
    const openS = this.#room(s, "suffix", rarity) > 0;
    if (!openP && !openS) return null;
    const v = (s.meta & NO_ATTACK ? 1 : 0) | (s.meta & NO_CASTER ? 2 : 0);
    const view = this.#view(v, this.ilvl);
    const present = s.st.map((x) => (x === ABSENT ? 0 : 1));
    const key = `${v}|${openP}|${openS}|${present.join("")}|${s.jp},${s.js},${s.cp},${s.cs},${s.own}`;
    let d = this.#draws.get(key);
    if (!d) this.#draws.set(key, (d = this.#draw(s, view, v, openP, openS)));
    if (d.each === 0) return null;
    const out: [number, number][] = [];
    const next = { ...s, rarity };
    this.options.forEach((o, i) => {
      if (s.st[i] !== ABSENT || !(o.side === "prefix" ? openP : openS) || this.#acrossFrom(s, o)) return;
      for (const [w, to] of [[view.ok[i]!, OK], [view.low[i]!, LOW]] as const) {
        if (w <= 0) continue;
        const st = s.st.slice();
        st[i] = to;
        out.push([this.#pack({ ...next, st }), w * d.each]);
      }
    });
    if (d.junkP > 0) out.push([this.#pack({ ...next, jp: s.jp + 1 }), d.junkP]);
    if (d.junkS > 0) out.push([this.#pack({ ...next, js: s.js + 1 }), d.junkS]);
    return this.#collect(out);
  }

  /** Whether this mod's group is on the item already, on the other side. A few groups are on both. */
  #acrossFrom(s: State, o: { side: Side; group: string }): boolean {
    return this.options.some((x, i) => x.group === o.group && x.side !== o.side && s.st[i] !== ABSENT);
  }

  #draw(s: State, view: View, v: number, openP: boolean, openS: boolean): Draw {
    const known = { prefix: 0, suffix: 0 };
    const wanted = { prefix: 0, suffix: 0 };
    const block = (side: Side, groups: readonly string[]): void => {
      for (const g of groups) known[side] += view.junk[side].get(g) ?? 0;
    };
    if (s.cp) block("prefix", this.#fillers.prefix?.groups ?? []);
    if (s.cs) block("suffix", this.#fillers.suffix?.groups ?? []);
    if (s.own && this.#fixed) for (const side of ["prefix", "suffix"] as const) this.#fixed.junk[side].forEach((g) => block(side, g));
    this.options.forEach((o, i) => {
      if (s.st[i] !== ABSENT) block(o.side === "prefix" ? "suffix" : "prefix", [o.group]);
      else if (!this.#acrossFrom(s, o)) wanted[o.side] += view.ok[i]! + view.low[i]!;
    });
    const d: Draw = { each: 0, junkP: 0, junkS: 0 };
    for (const a of this.#blocks("prefix", s.jp, v)) {
      const junkP = openP ? Math.max(0, view.junkTotal.prefix - known.prefix - a.blocked) : 0;
      for (const b of this.#blocks("suffix", s.js, v)) {
        const junkS = openS ? Math.max(0, view.junkTotal.suffix - known.suffix - b.blocked) : 0;
        const all = (openP ? wanted.prefix : 0) + (openS ? wanted.suffix : 0) + junkP + junkS;
        if (all <= 0) continue;
        const p = (a.p * b.p) / all;
        d.each += p;
        d.junkP += p * junkP;
        d.junkS += p * junkS;
      }
    }
    // Some junk may leave nothing to draw. The move is refused then, so share the rest out over it.
    const sum = d.each * ((openP ? wanted.prefix : 0) + (openS ? wanted.suffix : 0)) + d.junkP + d.junkS;
    if (sum > 0) {
      d.each /= sum;
      d.junkP /= sum;
      d.junkS /= sum;
    }
    return d;
  }

  /** Weight taken out of view `v` by `n` junk mods on a side, with the chance of each amount. */
  #blocks(side: Side, n: number, v: number): { blocked: number; p: number }[] {
    const key = `${side}|${n}|${v}`;
    let list = this.#junkBlocks.get(key);
    if (!list) {
      const plain = this.#view(0, this.ilvl).junk[side];
      const now = this.#view(v, this.ilvl).junk[side];
      const classes = new Map<string, { drawn: number; blocks: number; count: number }>();
      for (const [g, drawn] of plain) {
        const blocks = now.get(g) ?? 0;
        const c = classes.get(`${drawn}|${blocks}`);
        if (c) c.count++;
        else classes.set(`${drawn}|${blocks}`, { drawn, blocks, count: 1 });
      }
      this.#junkBlocks.set(key, (list = junkBlocks([...classes.values()], n)));
    }
    return list;
  }

  // -------------------------------------------------------------------------
  // Full rerolls: transmutation, alteration, alchemy, chaos, essences
  // -------------------------------------------------------------------------

  #reroll(rarity: 1 | 2, essence?: { modId: string; cap: number }, own: 0 | 1 = 0, mix: readonly FossilRecord[] = []): Outcomes {
    const key = `${rarity}|${essence?.modId ?? ""}|${essence?.cap ?? ""}|${own}|${mixName(mix)}`;
    let table = this.#rerolls.get(key);
    if (!table) this.#rerolls.set(key, (table = this.#fill(rarity, essence, own, mix)));
    return table;
  }

  /** Groups the fractured mods hold. */
  #fixedGroups(): Set<string> {
    const f = this.#fixed;
    return new Set(f ? [...f.junk.prefix.flat(), ...f.junk.suffix.flat(), ...this.options.filter((_, i) => f.st[i] !== ABSENT).map((o) => o.group)] : []);
  }

  #fill(rarity: 1 | 2, essence: { modId: string; cap: number } | undefined, own: 0 | 1, mix: readonly FossilRecord[]): Outcomes {
    const out: [number, number][] = [];
    for (const r of this.#rolled(rarity, essence, own, mix)) {
      out.push([this.#pack({ rarity, own, st: r.st, jp: r.jp, js: r.js, cp: 0, cs: 0, meta: 0 }), r.p]);
    }
    return this.#collect(out);
  }

  /** Everything one full roll can give, with the chance of each. `rough` lumps junk of about the same weight. */
  #rolled(rarity: 1 | 2, essence: { modId: string; cap: number } | undefined, own: 0 | 1, mix: readonly FossilRecord[], rough = false): Rolled[] {
    const fixed = own ? this.#fixed : null;
    const held = fixed ? this.#fixedGroups() : new Set<string>();
    const keptOn = (side: Side): number => (fixed ? fixed.junk[side].length + this.options.filter((o, i) => o.side === side && fixed.st[i] !== ABSENT).length : 0);
    const cap = Math.min(this.ilvl, essence?.cap ?? Infinity);
    const view = this.#view(0, cap, mix);
    const slots = slotsPerSide(this.itemClass, rarity);
    const counts = rarity === 1 ? MAGIC_COUNT_WEIGHTS : this.itemClass === ABYSS_JEWEL ? JEWEL_AFFIX_COUNT_WEIGHTS : AFFIX_COUNT_WEIGHTS;
    let forced: { side: Side; group: string; option: number; to: number } | null = null;
    if (essence) {
      const m = this.#input.file.mods.find((x) => x.id === essence.modId)!;
      const group = m.groups[0] ?? m.type;
      const option = this.options.findIndex((o) => o.group === group && o.side === m.side);
      const tier = buildPool(this.#input.file, this.#input.base, 1000).pool.find((x) => x.id === m.id)?.tier ?? null;
      forced = { side: m.side, group, option, to: option >= 0 && this.#reaches(this.options[option]!, m.type, tier) ? OK : LOW };
    }
    // A group that both sides can roll still comes once an item, so each side has to know of the other's.
    const groupsOn = (side: Side): Set<string> => new Set([...view.junk[side].keys(), ...this.options.flatMap((o, i) => (o.side === side && view.ok[i]! + view.low[i]! > 0 ? [o.group] : []))]);
    const suffixes = groupsOn("suffix");
    const both = [...groupsOn("prefix")].filter((g) => suffixes.has(g));
    const linkOf = (g: string): number => (both.includes(g) ? 1 << both.indexOf(g) : 0);
    const start = (side: Side) => {
      const wanted = this.options.flatMap((o, i) => (o.side === side && forced?.group !== o.group && !held.has(o.group) ? [{ bit: 1 << i, weight: view.ok[i]! + view.low[i]!, link: linkOf(o.group) }] : []));
      const classes = new Map<string | number, JunkClass>();
      for (const [g, weight] of view.junk[side]) {
        if (forced?.group === g || held.has(g)) continue;
        const link = linkOf(g);
        const key = link > 0 ? g : rough ? Math.round(Math.log(weight) / Math.log(ROUGH)) : weight;
        const c = classes.get(key);
        // The average, so the side's total stays exact.
        if (c) c.weight = (c.weight * c.count + weight) / ++c.count;
        else classes.set(key, { weight, count: 1, link });
      }
      const junk = [...classes.values()];
      const room = Math.max(0, slots - keptOn(side) - (forced?.side === side ? 1 : 0));
      const total = wanted.reduce((a, w) => a + w.weight, 0) + junk.reduce((a, c) => a + c.weight * c.count, 0);
      const key = `${side}|${room}|${wanted.map((w) => `${w.bit}:${w.weight}:${w.link}`)}|${junk.map((c) => `${c.weight}x${c.count}:${c.link}`)}`;
      let shapes = this.#shapes.get(key);
      if (!shapes) this.#shapes.set(key, (shapes = sideShapes(wanted, junk, room)));
      return { shapes, total, room };
    };
    const { outcomes } = fill(start("prefix"), start("suffix"), counts, keptOn("prefix") + keptOn("suffix") + (forced ? 1 : 0));
    const out: Rolled[] = [];
    for (const o of outcomes) {
      const mask = o.maskP | o.maskS;
      let rows: { st: number[]; p: number }[] = [{ st: fixed ? fixed.st.slice() : this.options.map(() => ABSENT), p: o.p }];
      this.options.forEach((_, i) => {
        if (forced?.option === i) for (const r of rows) r.st[i] = forced.to;
        if (!(mask & (1 << i))) return;
        const all = view.ok[i]! + view.low[i]!;
        rows = rows.flatMap((r) =>
          ([[OK, view.ok[i]!], [LOW, view.low[i]!]] as const).filter(([, w]) => w > 0).map(([to, w]) => {
            const st = r.st.slice();
            st[i] = to;
            return { st, p: (r.p * w) / all };
          }),
        );
      });
      const junk = (side: Side, n: number): number => n + (forced && forced.option < 0 && forced.side === side ? 1 : 0);
      for (const r of rows) out.push({ ...r, jp: junk("prefix", o.junkP), js: junk("suffix", o.junkS) });
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Which fossils
  // -------------------------------------------------------------------------

  /**
   * The mixes of fossils worth a table of their own. Every set of three would be hundreds, so each
   * size is built from the best of the size below, and the best few of each size are kept: by the
   * chance of finishing in one roll, of being one mod short, and by how many wanted mods it brings.
   */
  #chooseMixes(): FossilRecord[][] {
    const off = new Set(this.#input.off ?? []);
    const held = new Set(this.#input.fossilsHeld ?? []);
    const all = fossilsFor(this.#input.file).filter((f) => !off.has(f.name));
    const mine = all.filter((f) => held.has(f.name));
    const keep = new Map<string, FossilRecord[]>();
    type Tried = { mix: FossilRecord[]; score: MixScore };
    const search = (from: readonly FossilRecord[], own: 0 | 1, floor: MixScore, every: boolean): void => {
      let base: FossilRecord[][] = [[]];
      for (let size = 1; size <= MAX_FOSSILS; size++) {
        const seen = new Set<string>();
        const tried = base.flatMap((mix) => from.flatMap((f): Tried[] => {
          const next = [...mix, f].sort((a, b) => all.indexOf(a) - all.indexOf(b));
          const name = mixName(next);
          if (mix.some((x) => !canShare(x, f)) || seen.has(name)) return [];
          seen.add(name);
          return [{ mix: next, score: this.#scoreMix(next, own, true) }];
        }));
        const best = (of: readonly Tried[], by: keyof MixScore, n: number): Tried[] => [...of].sort((a, b) => b.score[by] - a.score[by]).slice(0, n);
        const exact = [...new Set((["done", "near", "wanted"] as const).flatMap((by) => best(tried, by, SCORED)))]
          .map(({ mix }): Tried => ({ mix, score: this.#scoreMix(mix, own) }));
        // Fossils in the stash run out, so the best mix is not enough: each of them needs one of its
        // own, and there has to be a way to use them side by side.
        const cover = every ? [...from.flatMap((f) => best(tried.filter((t) => t.mix.includes(f)), "done", 1)), ...apart(best(tried, "done", tried.length))] : [];
        // Even with this size switched off, the next one is built on it.
        if (!off.has(resonatorFor(size))) {
          for (const by of ["done", "near", "wanted"] as const) {
            for (const t of best(exact, by, BEST_MIXES)) if (t.score[by] > floor[by] * (1 + 1e-9)) keep.set(mixName(t.mix), t.mix);
          }
          for (const t of cover) if (t.score.wanted > 0) keep.set(mixName(t.mix), t.mix);
        }
        base = [...new Set([...best(exact, "done", MIXES_ON), ...best(exact, "near", MIXES_ON), ...cover].map((t) => t.mix))];
      }
    };
    // What suits a fresh roll need not suit an item with a fractured mod on it.
    for (const own of this.#fixed && this.#allow.has("fractured-reroll") ? ([0, 1] as const) : ([0] as const)) {
      // One to go and find has to beat a plain chaos orb at something.
      search(all, own, this.#scoreMix([], own), false);
      // One already in the stash is another try, however poor.
      if (mine.length > 0) search(mine, own, { done: 0, near: 0, wanted: 0 }, true);
    }
    return [...keep.values()];
  }

  /**
   * The mix of each size likeliest to finish in one roll, smallest first, while each beats the last.
   * null when no fossil beats a chaos orb.
   */
  bestFossils(): { chaos: number; best: { fossils: string[]; hit: number }[] } | null {
    if (this.#fixed && !this.#allow.has("fractured-reroll")) return null;
    const own = this.#fixed ? 1 : 0;
    const chaos = this.#scoreMix([], own).done;
    const best: { fossils: string[]; hit: number }[] = [];
    for (let size = 1; size <= MAX_FOSSILS; size++) {
      const top = this.#mixes.filter((m) => m.length === size).map((m) => ({ fossils: m.map((f) => f.name), hit: this.#scoreMix(m, own).done })).sort((a, b) => b.hit - a.hit)[0];
      if (top && top.hit > (best.at(-1)?.hit ?? chaos) * WORTH_IT) best.push(top);
    }
    return best.length > 0 ? { chaos, best } : null;
  }

  #scoreMix(mix: readonly FossilRecord[], own: 0 | 1 = 0, rough = false): MixScore {
    const s: MixScore = { done: 0, near: 0, wanted: 0 };
    for (const r of this.#rolled(2, undefined, own, mix, rough)) {
      const on = this.#needs.map((n) => Math.min(n.k, n.options.filter((i) => isOk(r.st[i]!)).length));
      const got = on.reduce((a, b) => a + b, 0);
      s.wanted += r.p * got;
      if (got >= this.wanted) s.done += r.p;
      if (got >= this.wanted - 1) s.near += r.p;
    }
    return s;
  }

  #essenceList: { variant: Variant; needsNormal: boolean; modId: string; cap: number; group: string; side: Side; odd: boolean }[] | null = null;

  #essences(normal: boolean, own: 0 | 1): Move[] {
    const { file, base } = this.#input;
    if (!this.#essenceList) {
      const pool = buildPool(file, base, this.ilvl).pool;
      this.#essenceList = file.essences.flatMap((e) => {
        const m = file.mods.find((x) => x.id === e.mod_id);
        // Whether an essence brings a mod this base or item level cannot hold is not confirmed. // VERIFY 5
        const odd = !pool.some((x) => x.id === e.mod_id);
        if (!m || (odd && !this.#allow.has("essence-any-base"))) return [];
        return { variant: { id: e.id, uses: { [e.name]: 1 } }, needsNormal: essenceNeedsNormal(e), modId: e.mod_id, cap: e.item_level_restriction ?? 1000, group: m.groups[0] ?? m.type, side: m.side, odd };
      });
    }
    const held = own ? this.#fixedGroups() : new Set<string>();
    const kept: State | null = own && this.#fixed ? { rarity: 2, own, st: this.#fixed.st, jp: 0, js: 0, cp: 0, cs: 0, meta: 0 } : null;
    return this.#essenceList
      .filter((e) => (normal || !e.needsNormal) && !held.has(e.group) && (!kept || this.#room(kept, e.side) > 0))
      .map((e) => move("essence", "essence", [e.variant], this.#reroll(2, e, own), undefined, own ? "fractured-reroll" : e.odd ? "essence-any-base" : undefined));
  }

  // -------------------------------------------------------------------------
  // Setting up
  // -------------------------------------------------------------------------

  #reaches(o: SimplePick, type: string, tier: number | null): boolean {
    return tier !== null && tier <= o.minTier && (!o.type || o.type === type);
  }

  #view(v: number, cap: number, mix: readonly FossilRecord[] = []): View {
    const key = `${cap}|${v}|${mixName(mix)}`;
    let view = this.#views.get(key);
    if (!view) {
      view = { ok: this.options.map(() => 0), low: this.options.map(() => 0), junk: { prefix: new Map(), suffix: new Map() }, junkTotal: { prefix: 0, suffix: 0 } };
      for (const e of this.#entries) {
        if (e.level > cap || (v & 1 && e.attack) || (v & 2 && e.caster)) continue;
        const weight = e.weight * factor(mix, e.tags);
        if (weight <= 0) continue;
        if (e.option >= 0) (e.good ? view.ok : view.low)[e.option]! += weight;
        else {
          const m = view.junk[e.side];
          m.set(e.group, (m.get(e.group) ?? 0) + weight);
          view.junkTotal[e.side] += weight;
        }
      }
      this.#views.set(key, view);
    }
    return view;
  }

  /**
   * Bench mods nobody wants, used to take up a slot. One that the pool cannot roll is best: it fills
   * the slot and rules nothing out. Failing that, all from the group with the least roll weight.
   */
  #fillerFor(side: Side, bench: readonly BenchOption[]): { variants: Variant[]; groups: string[] } | null {
    const junk = this.#view(0, this.ilvl).junk[side];
    const can = bench.filter((b) => !b.meta && b.mod.side === side && !b.mod.groups.some((g) => this.options.some((o) => o.group === g)));
    if (can.length === 0) return null;
    const cost = (b: BenchOption): number => b.mod.groups.reduce((a, g) => a + (junk.get(g) ?? 0), 0);
    const least = Math.min(...can.map(cost));
    const pick = can.filter((b) => cost(b) === least);
    const same = least === 0 ? pick : pick.filter((b) => b.mod.groups.join() === pick[0]!.mod.groups.join());
    // One per ingredient is enough: the fewest of each.
    const best = new Map<string, Variant>();
    for (const v of same.map(toVariant)) {
      const key = Object.keys(v.uses).sort().join();
      const seen = best.get(key);
      if (!seen || total(v) < total(seen)) best.set(key, v);
    }
    return { variants: [...best.values()], groups: least === 0 ? [] : [...same[0]!.mod.groups] };
  }

  #readFixed(start: Held | undefined): { st: number[]; junk: Record<Side, string[][]> } | null {
    const mods = start?.mods.filter((m) => m.fractured) ?? [];
    if (mods.length === 0) return null;
    const fixed = { st: this.options.map(() => ABSENT), junk: { prefix: [] as string[][], suffix: [] as string[][] } };
    for (const m of mods) {
      const i = this.options.findIndex((o) => o.side === m.side && m.groups.includes(o.group));
      if (i >= 0) fixed.st[i] = this.#reaches(this.options[i]!, m.type, m.tier) ? FRACTURED_OK : FRACTURED_LOW;
      else fixed.junk[m.side].push([...m.groups]);
    }
    return fixed;
  }

  /** Options of one pick that roll with the same weights and cost the same on the bench. */
  #findAlike(): number[][] {
    const sign = this.options.map((o, i) => {
      const rolls = this.#entries.filter((e) => e.option === i).map((e) => [e.level, e.weight, e.attack, e.caster, e.good, ...this.#mixes.map((m) => factor(m, e.tags))].join(":")).sort();
      const crafts = this.#wantedCrafts[i]!.map((v) => JSON.stringify(v.uses)).sort();
      // A fractured one is told apart by the item in hand.
      return `${o.pick}|${o.side}|${this.#fixed?.st[i] ? `f${i}` : ""}|${rolls}|${crafts}`;
    });
    const groups = new Map<string, number[]>();
    sign.forEach((k, i) => groups.set(k, [...(groups.get(k) ?? []), i]));
    return [...groups.values()];
  }

  // -------------------------------------------------------------------------
  // One number per state
  // -------------------------------------------------------------------------

  #pack(s: State): number {
    let st = s.st;
    for (const g of this.#alike) {
      if (g.length < 2) continue;
      if (st === s.st) st = st.slice();
      const sorted = g.map((i) => st[i]!).sort((a, b) => b - a);
      g.forEach((i, k) => (st[i] = sorted[k]!));
    }
    let n = 0;
    for (const x of st) n = n * 7 + x;
    n = n * 4 + s.jp;
    n = n * 4 + s.js;
    n = n * 4 + s.cp;
    n = n * 4 + s.cs;
    n = n * 32 + s.meta;
    return (n * 3 + s.rarity) * 2 + s.own;
  }

  #unpack(code: number): State {
    let n = code;
    const take = (radix: number): number => {
      const x = n % radix;
      n = Math.floor(n / radix);
      return x;
    };
    const own = take(2) as 0 | 1;
    const rarity = take(3) as 0 | 1 | 2;
    const meta = take(32);
    const cs = take(4);
    const cp = take(4);
    const js = take(4);
    const jp = take(4);
    const st = this.options.map(() => 0);
    for (let i = st.length - 1; i >= 0; i--) st[i] = take(7);
    return { rarity, own, st, jp, js, cp, cs, meta };
  }

  /** Add up outcomes that lead to the same state. */
  #collect(list: [number, number][]): Outcomes {
    const m = new Map<number, number>();
    for (const [code, p] of list) if (p > 0) m.set(code, (m.get(code) ?? 0) + p);
    return { to: [...m.keys()], chances: [...m.values()] };
  }
}

interface Rolled {
  st: number[];
  jp: number;
  js: number;
  p: number;
}

/** How a mix of fossils does in one roll on a plain rare. */
interface MixScore {
  /** Chance of the whole target. */
  done: number;
  /** Chance of the whole target or all but one mod of it. */
  near: number;
  /** Wanted mods on average. */
  wanted: number;
}

const mixName = (mix: readonly FossilRecord[]): string => mix.map((f) => f.name).join(" + ");

/** The best mixes that have no fossil in common, best first. */
const apart = <T extends { mix: readonly FossilRecord[] }>(ranked: readonly T[]): T[] => {
  const used = new Set<FossilRecord>();
  return ranked.filter((t) => {
    if (t.mix.some((f) => used.has(f))) return false;
    t.mix.forEach((f) => used.add(f));
    return true;
  });
};

const mixVariant = (mix: readonly FossilRecord[]): Variant => ({
  id: mixName(mix), uses: { ...Object.fromEntries(mix.map((f) => [f.name, 1])), [resonatorFor(mix.length)]: 1 },
});

interface Draw {
  /** Chance per unit of weight. */
  each: number;
  junkP: number;
  junkS: number;
}

const total = (v: Variant): number => Object.values(v.uses).reduce((a, b) => a + b, 0);

const toVariant = (b: BenchOption): Variant => ({
  id: b.mod.id,
  uses: Object.fromEntries(Object.entries(b.cost).map(([id, n]) => [currencyName(id), n])),
});

const sure = (code: number): Outcomes => ({ to: [code], chances: [1] });

const move = (kind: MoveKind, builder: Move["builder"], variants: readonly Variant[], outcomes: Outcomes, job?: BenchJob, unconfirmed?: UnconfirmedId): Move => ({
  kind, builder, variants, outcomes, ...(job ? { job } : {}), ...(unconfirmed ? { unconfirmed } : {}),
});
