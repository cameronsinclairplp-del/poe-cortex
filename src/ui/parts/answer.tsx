import type { Answer, RouteStep } from "../../stream/events.ts";
import type { Check, MethodRow } from "../../stream/view.ts";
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
  const gap = answer.runnerUp ? Math.round((answer.chance - answer.runnerUp.chance) * 100) : null;
  const fresh = Math.round((answer.freshBaseChance - answer.chance) * 100);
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
        <dd>{answer.runsOutFirst ?? "Nothing in a typical craft"}</dd>
        {answer.runnerUp && gap !== null && (
          <>
            <dt>Runner-up</dt>
            <dd>
              {answer.runnerUp.method}, <span class={s.num}>{gap}</span> points behind
            </dd>
          </>
        )}
        <dt>Fresh base instead</dt>
        <dd>{fresh === 0 ? "Same chance, so use this one" : `${Math.abs(fresh)} points ${fresh > 0 ? "better" : "worse"}`}</dd>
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
  const best = rows.find((r) => r.best)?.chance ?? 0;
  return (
    <table class={s.methods}>
      <caption class="sr-only">The best route for each method, on the same stash</caption>
      <thead>
        <tr>
          <th scope="col">Method</th>
          <th scope="col">Finishes</th>
          <th scope="col">Behind by</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.method} class={cx(r.best && s.best)}>
            <th scope="row">
              {r.method}
              <span class={s.uses}>{r.uses}</span>
            </th>
            <td>{r.chance === 0 ? "Never" : chanceText(r.chance)}</td>
            <td class={cx(r.close && !r.best && s.words)}>{r.best ? "Chosen" : r.close ? "Too close to call" : Math.round((best - r.chance) * 100)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
