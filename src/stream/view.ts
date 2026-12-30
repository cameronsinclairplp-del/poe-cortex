// Folds the event stream into what the screen shows. Pure: same events, same view.

import { BUILDERS, ROLES, type Answer, type BuilderId, type CheckResult, type CurvePoint, type Need, type RoleId, type SolveEvent } from "./events.ts";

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
  chance: number;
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
const plural = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;

export function emptyView(): View {
  const crew = Object.fromEntries(ROLES.map((r) => [r, { status: "idle", line: "" } satisfies CrewMember])) as Record<RoleId, CrewMember>;
  return {
    phase: "empty",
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
      return { ...emptyView(), phase: "enumerating", crafts: { done: 0, total: e.crafts, finished: 0, drawn: 0 }, crew: { ...emptyView().crew, boss: { status: "working", line: "Sizing the craft" } } };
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
      if (e.role !== "boss") return { ...v, phase: "solving", crew: crew(e.role, "working", `Solving its own route, sweep ${e.sweep}`) };
      return { ...v, phase: "solving", sweep: e.sweep, change: e.change, crew: crew("boss", "working", `Solving ${plural(v.states, "state")}, sweep ${e.sweep}`) };
    }
    case "answer": {
      const next = { ...v.crew };
      for (const r of BUILDERS) if (next[r].status === "working") next[r] = { status: "done", line: "Route handed to the critic" };
      next.boss = { status: "done", line: `Route picked from ${plural(v.states, "state")}` };
      return { ...v, answer: e.answer, checking: true, crew: next };
    }
    case "simulate": {
      const finishing = e.done > 0 ? e.finished / e.done : 0;
      const rows = e.paths.map((p): TapeRow => ({ craft: p.craft, steps: p.steps, ranOut: p.ranOut, lastState: p.states.at(-1) ?? 0 }));
      return {
        ...v,
        phase: "simulating",
        crafts: { done: e.done, total: e.total, finished: e.finished, drawn: v.crafts.drawn + e.paths.length },
        tape: [...rows.reverse(), ...v.tape].slice(0, TAPE_ROWS),
        crew: crew("simulators", e.done < e.total ? "working" : "done", `${count(e.done)} of ${count(e.total)} crafts, ${percent(finishing)} finishing`),
      };
    }
    case "critic": {
      const methods = [...v.methods, { method: e.method, role: e.role, chance: e.chance, uses: e.uses, close: e.close, best: e.best }];
      const gap = v.answer ? Math.round((v.answer.chance - e.chance) * 100) : 0;
      const line = e.best ? `${e.method}: ${percent(e.chance)}, the one to beat` : e.close ? `${e.method}: ${percent(e.chance)}, too close to call` : `${e.method}: ${percent(e.chance)}, ${plural(gap, "point")} behind`;
      return { ...v, methods, crew: { ...crew("critic", "working", line), [e.role]: { status: "done", line: `${percent(e.chance)} on its own` } } };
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
          critic: v.crew.critic.status === "working" ? { ...v.crew.critic, status: "done" } : v.crew.critic,
        },
      };
    }
    case "needs": {
      const short = e.needs.find((n) => n.typical !== null && n.have !== null && n.have < n.typical);
      const line = short ? `Short ${count(short.typical! - short.have!)} ${short.ingredient}` : "Your stash covers a typical craft";
      return { ...v, needs: e.needs, curve: e.curve, curveOf: e.curveOf, crew: crew("quartermaster", "done", line) };
    }
    case "plan":
      return v;
    case "error":
      return { ...v, phase: "error", checking: false, error: e.message };
    case "done": {
      const next = { ...v.crew };
      for (const r of ROLES) if (next[r].status === "working") next[r] = { ...next[r], status: "done" };
      return { ...v, phase: "settled", checking: false, realMs: e.t, crew: next };
    }
  }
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
  chaos: "Chaos and alchemy",
  magic: "Alteration and regal",
  exalt: "Exalt and annul",
  bench: "Bench and locks",
  simulators: "Simulators",
  critic: "Critic",
  reviewer: "Reviewer",
  quartermaster: "Quartermaster",
};

