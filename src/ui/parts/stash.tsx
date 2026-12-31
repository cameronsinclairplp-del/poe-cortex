import { useId, useState } from "preact/hooks";
import type { FossilTry, Need } from "../../stream/events.ts";
import { list } from "../../solver/words.ts";
import { SULPHITE } from "../../sourcing/sourcing.ts";
import { chanceText, count, cx } from "../cx.ts";
import { Button, NumberField } from "./controls.tsx";
import s from "./stash.module.css";

export interface StashView {
  ingredient: string;
  have: number | null;
  need: number | null;
  off?: boolean;
}

export const shortBy = (have: number | null, need: number | null): number => (have === null || need === null ? 0 : Math.max(0, need - have));

export function StashRow({ row, onChange }: { row: StashView; onChange?: (have: number | null) => void }) {
  const short = shortBy(row.have, row.need);
  return (
    <li class={cx(s.stash, row.off && s.off)}>
      <span class={s.name}>{row.ingredient}</span>
      <NumberField label={`${row.ingredient}, how many you will spend`} hideLabel value={row.have} disabled={row.off ?? false} {...(onChange ? { onChange } : {})} />
      <span class={cx(s.standing, short > 0 && s.short)}>
        {row.off ? "Switched off" : row.need === null ? "Fallback only" : row.have === null ? `Typical craft uses ${count(row.need)}` : short > 0 ? `${count(short)} short of a typical craft` : "Covers a typical craft"}
      </span>
    </li>
  );
}

export function StashList({ rows, onChange }: { rows: readonly StashView[]; onChange?: (ingredient: string, have: number | null) => void }) {
  return (
    <ul class={s.list}>
      {rows.map((r) => (
        <StashRow key={r.ingredient} row={r} {...(onChange ? { onChange: (n: number | null) => onChange(r.ingredient, n) } : {})} />
      ))}
    </ul>
  );
}

export function SourceNote({ source }: { source: Need["source"] }) {
  if (!source) return <p class={s.source}>No source found yet, so this is left blank</p>;
  return (
    <div class={s.source}>
      <p>{source.text}</p>
      <p>
        {source.cite && <a href={source.cite}>Source</a>}
        {source.also && <a href={source.also}>Prices</a>}
        {source.checked ? <span class={s.checked}>Checked in game {source.checked}</span> : <span class={s.unchecked}>Not checked in game yet</span>}
      </p>
    </div>
  );
}

const cell = (n: number | null): string => (n === null ? "–" : count(n));

/** Which fossils to Delve for: the best one, pair and three for this target, each against a chaos orb. */
export function FossilTable({ chaos, best }: { chaos: number; best: readonly FossilTry[] }) {
  const id = useId();
  const [open, setOpen] = useState<number | null>(null);
  return (
    <table class={s.needs}>
        <caption class="sr-only">Chance that one roll finishes the target, by the fossils in it</caption>
        <thead>
          <tr>
            <th scope="col">In one resonator</th>
            <th scope="col">Finishes in one roll</th>
            <th scope="col">
              <span class="sr-only">Where to get them</span>
            </th>
          </tr>
        </thead>
        {best.map((b, i) => {
          const name = list(b.fossils.map((f) => f.replace(/ Fossil$/, "")));
          return (
            <tbody key={name}>
              <tr>
                <th scope="row">{name}</th>
                <td>{chanceText(b.hit)}</td>
                <td>
                  <Button variant="text" aria-expanded={open === i} aria-controls={`${id}-${i}`} aria-label={`Where to get ${name}`} onClick={() => setOpen(open === i ? null : i)}>
                    {open === i ? "Hide" : "Where"}
                  </Button>
                </td>
              </tr>
              {open === i && (
                <tr id={`${id}-${i}`}>
                  <td colSpan={3} class={s.sourceCell}>
                    {b.sources.map((x) => (
                      <div key={x.name} class={s.part}>
                        <p class={s.name}>{x.name}</p>
                        <SourceNote source={x.source} />
                      </div>
                    ))}
                    <SourceNote source={SULPHITE} />
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
        <tbody>
          <tr class={s.against}>
            <th scope="row">A Chaos Orb, to compare</th>
            <td>{chanceText(chaos)}</td>
            <td />
          </tr>
        </tbody>
    </table>
  );
}

export function NeedsTable({ needs }: { needs: readonly Need[] }) {
  const id = useId();
  const [open, setOpen] = useState<string | null>(null);
  return (
    <table class={s.needs}>
      <caption class="sr-only">What the route uses against what you have</caption>
      <thead>
        <tr>
          <th scope="col">Ingredient</th>
          <th scope="col">Typical</th>
          <th scope="col">9 in 10</th>
          <th scope="col">Have</th>
          <th scope="col">Short</th>
          <th scope="col">
            <span class="sr-only">Where to get it</span>
          </th>
        </tr>
      </thead>
      {needs.map((n, i) => {
        const short = shortBy(n.have, n.typical);
        const isOpen = open === n.ingredient;
        return (
          <tbody key={n.ingredient}>
            <tr>
              <th scope="row">{n.ingredient}</th>
              <td>{cell(n.typical)}</td>
              <td>{cell(n.ninety)}</td>
              <td>{cell(n.have)}</td>
              <td class={cx(short > 0 && s.short)}>{n.typical === null || n.have === null ? "–" : count(short)}</td>
              <td>
                <Button variant="text" aria-expanded={isOpen} aria-controls={`${id}-${i}`} aria-label={`Where to get ${n.ingredient}`} onClick={() => setOpen(isOpen ? null : n.ingredient)}>
                  {isOpen ? "Hide" : "Where"}
                </Button>
              </td>
            </tr>
            {isOpen && (
              <tr id={`${id}-${i}`}>
                <td colSpan={6} class={s.sourceCell}>
                  <SourceNote source={n.source} />
                </td>
              </tr>
            )}
          </tbody>
        );
      })}
    </table>
  );
}
