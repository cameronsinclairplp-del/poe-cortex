// Folds the event stream into what the screen shows. Pure: same events, same view.

import { BUILDERS, ROLES, type Answer, type BuilderId, type CheckResult, type CurvePoint, type FossilTry, type Need, type RoleId, type SolveEvent } from "./events.ts";

export type Phase = "empty" | "enumerating" | "tables" | "solving" | "simulating" | "settled" | "error";
export type CrewStatus = "idle" | "working" | "done" | "flagged";

export interface CrewMember {
  status: CrewStatus;
  line: string;
}

export interface TapeRow {
  craft: number;
  steps: number;
  ranOut: string | null;
  /** Code-independent: how many wanted mods the last state still missed is read from the swarm. */
  lastState: number;
}

export interface MethodRow {
  method: string;
  role: BuilderId;
  chance: number | null;
  times: number | null;
  uses: string;
  close: boolean;
  best: boolean;
}

export interface Check {
  name: string;
  result: CheckResult;
  detail: string;
}

export interface View {
  phase: Phase;
  /** How many wanted mods, so how many shells. */
  wanted: number;
  states: number;
  sweep: number;
  change: number | null;
  crew: Record<RoleId, CrewMember>;
  crafts: { done: number; total: number; finished: number; drawn: number };
  tape: TapeRow[];
  answer: Answer | null;
  /** The answer is known and the critic or reviewer is still working. */
  checking: boolean;
  methods: MethodRow[];
  checks: Check[];
  needs: Need[];
  fossils: { chaos: number; best: FossilTry[] } | null;
  curve: CurvePoint[];
  curveOf: string;
  error: string | null;
  /** Real length of the solve, once it is over. */
  realMs: number | null;
}

export const TAPE_ROWS = 200;

const count = (n: number): string => n.toLocaleString("en-AU");
const percent = (p: number): string => `${Math.round(p * 100)}%`;
const odds = (p: number): string => `${(p * 100).toFixed(p < 0.01 ? 2 : 1)}%`;
/** Below this, a method's own best route is the best route itself. */
export const SAME = 1 + 1e-6;
/** How much more a route takes than the best one. */
export const timesText = (n: number): string => (n < 9.95 ? `${n.toFixed(1)} times` : `${count(Math.round(n))} times`);
/** Whole points, unless that would round a real chance down to nothing. */
const share = (p: number): string => (p > 0 && p < 0.01 ? odds(p) : percent(p));
const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

export function emptyView(): View {
  const crew = Object.fromEntries(ROLES.map((r) => [r, { status: "idle", line: "" } satisfies CrewMember])) as Record<RoleId, CrewMember>;
  return {
    phase: "empty",
    wanted: 3,
    states: 0,
    sweep: 0,
    change: null,
    crew,
    crafts: { done: 0, total: 0, finished: 0, drawn: 0 },
    tape: [],
    answer: null,
    checking: false,
    methods: [],
    checks: [],
    needs: [],
    fossils: null,
    curve: [],
    curveOf: "",
    error: null,
    realMs: null,
  };
}

export function applyEvent(v: View, e: SolveEvent): View {
  const crew = (role: RoleId, status: CrewStatus, line: string): Record<RoleId, CrewMember> => ({ ...v.crew, [role]: { status, line } });
  switch (e.kind) {
    case "start":
      return { ...emptyView(), wanted: Math.max(1, e.wanted), phase: "enumerating", crafts: { done: 0, total: e.crafts, finished: 0, drawn: 0 }, crew: { ...emptyView().crew, boss: { status: "working", line: "Sizing the craft" } } };
    case "states": {
      const states = v.states + e.codes.length;
      return { ...v, states, crew: crew("boss", "working", `Counted ${plural(states, "state")}`) };
    }
    case "origin":
      return v;
    case "table":
      return {
        ...v,
        phase: "tables",
        crew: crew(e.role, "working", `${e.label}, ${count(e.done)} of ${count(e.total)}${e.hit === null ? "" : `, ${odds(e.hit)} hit`}`),
      };
    case "off":
      return { ...v, crew: crew(e.role, e.unconfirmed ? "flagged" : "done", e.reason) };
    case "sweep": {
      if (e.role !== "boss") return { ...v, phase: v.answer ? v.phase : "solving", crew: crew(e.role, "working", `Solving its own route, sweep ${e.sweep}`) };
      return { ...v, phase: "solving", sweep: e.sweep, change: e.change, crew: crew("boss", "working", `Solving ${plural(v.states, "state")}, sweep ${e.sweep}`) };
    }
    case "fossils":
      return { ...v, fossils: { chaos: e.chaos, best: e.best } };
    case "answer": {
      const next = { ...v.crew };
      for (const r of BUILDERS) if (next[r].status === "working") next[r] = { status: "done", line: "Route handed to the critic" };
      next.boss = { status: "done", line: `Route picked from ${plural(v.states, "state")}` };
      return { ...v, answer: e.answer, checking: true, crew: next };
    }
    case "search":
      return { ...v, phase: "solving", crew: crew("boss", "working", `Tried ${plural(e.tried, "way")} to spend your stash, best ${share(e.best)}`) };
    case "simulate": {
      const finishing = e.done > 0 ? e.finished / e.done : 0;
      const rows = e.paths.map((p): TapeRow => ({ craft: p.craft, steps: p.steps, ranOut: p.ranOut, lastState: p.states.at(-1) ?? 0 }));
      return {
        ...v,
        phase: "simulating",
        crafts: { done: e.done, total: e.total, finished: e.finished, drawn: v.crafts.drawn + e.paths.length },
        tape: [...rows.reverse(), ...v.tape].slice(0, TAPE_ROWS),
        crew: crew("simulators", e.done < e.total ? "working" : "done", e.done < e.total ? `${count(e.done)} crafts, ${percent(finishing)} finish` : `All ${count(e.total)} run, ${percent(finishing)} finish`),
      };
    }
    case "critic": {
      const methods = [...v.methods, { method: e.method, role: e.role, chance: e.chance, times: e.times, uses: e.uses, close: e.close, best: e.best }];
      const never = e.chance === 0 || (e.chance === null && e.times === null);
      const same = !e.best && e.times !== null && e.times < SAME;
      const score = never ? (e.chance === 0 ? "none finished" : "not sure to finish") : same ? "the same route" : e.chance !== null ? share(e.chance) : e.best ? "uses the least" : `${timesText(e.times!)} the use`;
      const gap = e.chance !== null && v.answer?.chance != null ? `, ${plural(points(v.answer.chance - e.chance), "point")} behind` : "";
      const line = `${e.method}: ${score}${e.best ? ", the one to beat" : never || same ? "" : e.close ? ", too close to call" : gap}`;
      const own = never ? (e.chance === 0 ? "No craft finished on its own" : "Not sure to finish on its own") : same ? "Its route is the best too" : e.chance !== null ? `${share(e.chance)} to finish` : e.best ? "Its route is the best" : `${timesText(e.times!)} the use of the best`;
      return { ...v, methods, crew: { ...crew("critic", "working", line), [e.role]: { status: "done", line: own } } };
    }
    case "check": {
      const checks = [...v.checks, { name: e.name, result: e.result, detail: e.detail }];
      const passed = checks.filter((c) => c.result === "passed").length;
      const flags = checks.length - passed;
      const over = e.done === e.total;
      return {
        ...v,
        checks,
        crew: {
          ...crew("reviewer", flags > 0 && over ? "flagged" : over ? "done" : "working", `${passed} of ${e.total} checks passed${flags > 0 ? `, ${plural(flags, "flag")}` : ""}`),
          critic: v.crew.critic.status === "working" ? { status: "done", line: criticSummary(v) } : v.crew.critic,
        },
      };
    }
    case "needs": {
      const short = e.needs.filter((n) => n.typical !== null && n.have !== null && n.have < n.typical).length;
      const asked = e.needs.filter((n) => n.typical !== null && n.have === null).length;
      const line = asked > 0 ? `Needs your count of ${plural(asked, "ingredient")}` : short > 0 ? `Short of ${plural(short, "ingredient")}` : "Your stash covers a typical craft";
      return { ...v, needs: e.needs, curve: e.curve, curveOf: e.curveOf, crew: crew("quartermaster", "done", line) };
    }
    case "plan":
      return v;
    case "error": {
      const stopped = Object.fromEntries(ROLES.map((r) => [r, v.crew[r].status === "working" ? { status: "idle", line: "Stopped" } : v.crew[r]])) as Record<RoleId, CrewMember>;
      return { ...v, crew: stopped, phase: "error", checking: false, error: e.message };
    }
    case "done": {
      const next = { ...v.crew };
      for (const r of ROLES) if (next[r].status === "working") next[r] = { ...next[r], status: "done" };
      return { ...v, phase: "settled", checking: false, realMs: e.t, crew: next };
    }
  }
}

/** How far behind, in whole points. A rival ahead by luck alone is level. */
const points = (gap: number): number => Math.max(0, Math.round(gap * 100));

function criticSummary(v: View): string {
  const rivals = v.methods.filter((m) => !m.best);
  const best = v.methods.find((m) => m.best);
  if (!best || rivals.length === 0) return "No other route to compare";
  const scored = plural(rivals.length, "rival");
  if (best.chance !== null) return `${scored} scored, ${plural(points(best.chance - Math.max(...rivals.map((m) => m.chance ?? 0))), "point")} behind`;
  const nearest = Math.min(...rivals.map((m) => m.times ?? Infinity));
  return nearest === Infinity ? `${scored} scored, none is sure to finish` : `${scored} scored, the nearest at ${timesText(nearest)} the use`;
}

export function foldEvents(events: Iterable<SolveEvent>): View {
  let v = emptyView();
  for (const e of events) v = applyEvent(v, e);
  return v;
}

/** The crew roles as shown, with the builders' methods in plain words. */
export const ROLE_NAMES: Record<RoleId, string> = {
  boss: "Boss",
  essence: "Essences",
  fossil: "Fossils",
  chaos: "Chaos and alchemy",
  magic: "Alteration and regal",
  exalt: "Exalt and annul",
  bench: "Bench and locks",
  simulators: "Simulators",
  critic: "Critic",
  reviewer: "Reviewer",
  quartermaster: "Quartermaster",
};

