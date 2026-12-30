import { area, curveMonotoneX, line } from "d3-shape";
import { scaleLinear } from "d3-scale";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { STUCK, type CurvePoint } from "../../stream/events.ts";
import type { TapeRow } from "../../stream/view.ts";
import { count, cx, percent } from "../cx.ts";
import s from "./deck.module.css";

/** The newest simulated crafts. Hovering holds it still so a row can be read. */
export function Tape({ rows, crafts }: { rows: readonly TapeRow[]; crafts: { done: number; drawn: number } }) {
  const [held, hold] = useState<readonly TapeRow[] | null>(null);
  const shown = held ?? rows;
  if (rows.length === 0) return <p class={s.quiet}>Each simulated craft lands here as it ends</p>;
  return (
    <div class={s.tapeWrap} tabIndex={0} role="group" aria-label="Simulated crafts" onPointerEnter={() => hold(rows)} onPointerLeave={() => hold(null)} onFocus={() => hold(rows)} onBlur={() => hold(null)}>
      <table class={s.tape}>
        <caption class="sr-only">
          The newest of {count(crafts.drawn)} simulated crafts, sampled from {count(crafts.done)}
        </caption>
        <thead>
          <tr>
            <th scope="col">Craft</th>
            <th scope="col">Steps</th>
            <th scope="col">How it ended</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.craft} class={cx(r.ranOut !== null && s.ranOut)}>
              <td>{count(r.craft)}</td>
              <td>{count(r.steps)}</td>
              <td>{r.ranOut === null ? "Finished" : r.ranOut === STUCK ? "Stuck, no move left" : `Ran out, ${r.ranOut} last`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface OddsCurveProps {
  points: readonly CurvePoint[];
  of: string;
  typical: number | null;
  ninety: number | null;
  have: number | null;
}

const PAD = { top: 20, right: 12, bottom: 24, left: 36 };

export function OddsCurve({ points, of, typical, ninety, have }: OddsCurveProps) {
  const box = useRef<HTMLDivElement>(null);
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 });
  const [at, setAt] = useState<CurvePoint | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = (): void => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, [points.length > 0]);
  if (points.length === 0) return <p class={s.quiet}>The curve appears once the route is known</p>;

  const last = points.at(-1)!.used;
  const x = scaleLinear().domain([0, last]).range([PAD.left, Math.max(PAD.left + 1, w - PAD.right)]);
  const y = scaleLinear().domain([0, 1]).range([Math.max(PAD.top + 1, h - PAD.bottom), PAD.top]);
  const chanceAt = (used: number): number => {
    const i = points.findIndex((p) => p.used >= used);
    if (i <= 0) return points[Math.max(0, i)]!.chance;
    const [a, b] = [points[i - 1]!, points[i]!];
    return a.chance + ((b.chance - a.chance) * (used - a.used)) / (b.used - a.used);
  };
  const path = line<CurvePoint>().x((p) => x(p.used)).y((p) => y(p.chance)).curve(curveMonotoneX);
  const band = area<CurvePoint>().x((p) => x(p.used)).y0(y(0)).y1((p) => y(p.chance)).curve(curveMonotoneX);
  const inBand = typical !== null && ninety !== null ? [{ used: typical, chance: chanceAt(typical) }, ...points.filter((p) => p.used > typical && p.used < ninety), { used: ninety, chance: chanceAt(ninety) }] : [];
  const read = (e: PointerEvent): void => {
    const left = (e.currentTarget as Element).getBoundingClientRect().left;
    const used = Math.round(Math.min(last, Math.max(0, x.invert(e.clientX - left))));
    setAt({ used, chance: chanceAt(used) });
  };
  const stash = have === null ? null : Math.min(have, last);

  return (
    <div class={s.curveWrap}>
      <div ref={box} class={s.curve} onPointerMove={read} onPointerLeave={() => setAt(null)}>
        <svg width={w} height={h} aria-hidden="true">
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line class={s.grid} x1={PAD.left} x2={w - PAD.right} y1={y(t)} y2={y(t)} />
              <text class={s.tick} x={PAD.left - 8} y={y(t)} dy="0.32em" text-anchor="end">
                {percent(t)}
              </text>
            </g>
          ))}
          {x.ticks(5).map((t) => (
            <text key={t} class={s.tick} x={x(t)} y={h - 6} text-anchor="middle">
              {count(t)}
            </text>
          ))}
          <path class={s.band} d={band(inBand) ?? ""} />
          <path class={s.path} d={path(points) ?? ""} />
          {stash !== null && (
            <g>
              <line class={s.stash} x1={x(stash)} x2={x(stash)} y1={PAD.top - 6} y2={y(0)} />
              <text class={s.stashText} x={x(stash) + (stash > last * 0.7 ? -6 : 6)} y={PAD.top - 2} text-anchor={stash > last * 0.7 ? "end" : "start"}>
                You have {count(have!)}
              </text>
            </g>
          )}
          {at && (
            <g>
              <line class={s.cross} x1={x(at.used)} x2={x(at.used)} y1={PAD.top} y2={y(0)} />
              <circle class={s.dot} cx={x(at.used)} cy={y(at.chance)} r={4} />
            </g>
          )}
        </svg>
      </div>
      <p class={s.words}>
        {at ? (
          <>
            {count(at.used)} used: {percent(at.chance)} have finished
          </>
        ) : typical !== null && ninety !== null ? (
          <>
            Half finish within {count(typical)}, 9 in 10 within {count(ninety)}
            {have !== null && `. Your ${count(have)} alone finish ${percent(chanceAt(have))}`}
          </>
        ) : (
          of
        )}
      </p>
    </div>
  );
}
