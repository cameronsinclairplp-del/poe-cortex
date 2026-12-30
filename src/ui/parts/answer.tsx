import type { Answer, RouteStep } from "../../stream/events.ts";
import { SAME, timesText, type Check, type MethodRow } from "../../stream/view.ts";
import { chanceText, cx, percent } from "../cx.ts";
import { StatReadout } from "./readouts.tsx";
import s from "./answer.module.css";

export function CheckFlag({ check }: { check: Check }) {
  if (check.result === "passed") return null;
  const failed = check.result === "failed";
  return (
    <div role="status" class={cx(s.flag, failed && s.failed)}>
      <p class={s.flagTitle}>{failed ? `Check failed: ${check.name}` : check.name}</p>
      <p class={s.flagDetail}>{check.detail}</p>
    </div>
  );
}

export interface NextStepProps {
  answer: Answer | null;
  checking: boolean;
  checks: readonly Check[];
  /** What to say while there is no answer. */
  waiting: string;
}

export function NextStepCard({ answer, checking, checks, waiting }: NextStepProps) {
  if (!answer) {
    return (
      <div class={s.next}>
        <p class={s.waiting}>{waiting}</p>
        <StatReadout label="Chance of finishing with your stash" value={null} format={percent} size="display" />
      </div>
    );
  }
  return (
    <div class={s.next}>
      <p class={s.action} role="status">
        {answer.next}
      </p>
      <p class={s.why}>{answer.why}</p>
      <div class={s.odds}>
        <StatReadout
          label="Chance of finishing with your stash"
          value={answer.chance}
          format={percent}
          size="display"
          from="Worked out by the solver from the game's own mod weights and the counts in your stash. Best route found, not a proven best."
        />
        {checking && <span class={s.checking}>Checking</span>}
      </div>
      <dl class={s.facts}>
        <dt>Runs out first</dt>
        <dd>{answer.runsOutFirst ?? (answer.chance === null ? "Enter your counts to see" : "Nothing in a typical craft")}</dd>
        {answer.runnerUp && (
          <>
            <dt>Runner-up</dt>
            <dd>
              {answer.runnerUp.method}, <span class={s.num}>{behind(answer.chance, answer.runnerUp.chance, answer.runnerUp.times)}</span>
            </dd>
          </>
        )}
        <dt>Fresh base instead</dt>
        <dd>{freshText(answer)}</dd>
        <dt>Lowest item level</dt>
        <dd>
          <span class={s.num}>{answer.lowestIlvl.level}</span>, {answer.lowestIlvl.because.charAt(0).toLowerCase() + answer.lowestIlvl.because.slice(1)}
        </dd>
      </dl>
      {checks.map((c) => (
        <CheckFlag key={c.name} check={c} />
      ))}
    </div>
  );
}

function behind(best: number | null, chance: number | null, times: number | null): string {
  if (best !== null && chance !== null) return `${Math.round((best - chance) * 100)} points behind`;
  return times === null ? "not sure to finish" : `${timesText(times)} the use`;
}

function freshText({ chance, freshBaseChance, freshBaseTimes, freshBase }: Answer): string {
  if (chance !== null && freshBaseChance !== null) {
    const fresh = Math.round((freshBaseChance - chance) * 100);
    return fresh === 0 ? "Same chance, so use this one" : `${Math.abs(fresh)} points ${fresh > 0 ? "better" : "worse"}`;
  }
  if (freshBaseTimes === null) return freshBase ?? "Not worked out";
  return freshBaseTimes > 1.02 ? `Takes ${timesText(freshBaseTimes)} as much` : "Takes about the same";
}

export function RouteLadder({ route, current }: { route: readonly RouteStep[]; current: string | null }) {
  return (
    <ol class={s.route}>
      {route.map((step, i) => (
        <li key={step.id} class={cx(s.step, step.id === current && s.current)} aria-current={step.id === current ? "step" : undefined}>
          <span class={s.stepNo} aria-hidden="true">
            {i + 1}
          </span>
          <div>
            <p class={s.stepAction}>{step.action}</p>
            {step.unlock && <p class={s.unlock}>{step.unlock}</p>}
            <ol class={s.outcomes}>
              {step.outcomes.map((o) => (
                <li key={o.when} class={s.outcome}>
                  <span class={s.chance}>{o.chance === null ? "" : chanceText(o.chance)}</span>
                  <span class={s.when}>{o.when}</span>
                  <span class={cx(s.then, o.ends === "finished" && s.finished, o.ends === "stopped" && s.stopped)}>{o.then}</span>
                </li>
              ))}
            </ol>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function MethodTable({ rows }: { rows: readonly MethodRow[] }) {
  const best = rows.find((r) => r.best)?.chance ?? null;
  const never = (r: MethodRow): boolean => r.chance === 0 || (r.chance === null && r.times === null);
  return (
    <table class={s.methods}>
      <caption class="sr-only">The best route for each method, on the same stash</caption>
      <thead>
        <tr>
          <th scope="col">Method</th>
          {best !== null && <th scope="col">Finishes</th>}
          <th scope="col">{best !== null ? "Behind by" : "Uses"}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.method} class={cx(r.best && s.best)}>
            <th scope="row">
              {r.method}
              <span class={s.uses}>{r.uses}</span>
            </th>
            {best !== null && <td>{never(r) ? "Never" : chanceText(r.chance ?? 0)}</td>}
            <td class={cx(r.close && !r.best && s.words)}>
              {r.best ? "Chosen" : r.times !== null && r.times < SAME ? "The same route" : r.close ? "Too close to call" : best !== null ? Math.round((best - (r.chance ?? 0)) * 100) : never(r) ? "Not sure to finish" : timesText(r.times!)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
