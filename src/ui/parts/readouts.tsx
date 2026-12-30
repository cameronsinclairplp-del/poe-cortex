import type { ComponentChildren } from "preact";
import { cx } from "../cx.ts";
import { useCounted } from "../motion.ts";
import { Tooltip } from "./controls.tsx";
import s from "./readouts.module.css";

export interface StatProps {
  label: string;
  value: number | null;
  format: (n: number) => string;
  size?: "display" | "xl";
  unit?: string;
  note?: ComponentChildren;
  /** Where the number came from. Shown on hover and focus. */
  from?: string;
}

export function StatReadout({ label, value, format, size = "xl", unit, note, from }: StatProps) {
  const shown = useCounted(value);
  const numeral = (
    <span class={cx(s.numeral, s[size], shown === null && s.none)}>
      {shown === null ? "–" : format(shown)}
      {unit && shown !== null && <span class={s.unit}> {unit}</span>}
    </span>
  );
  return (
    <div class={s.stat}>
      <span class={s.label}>{label}</span>
      {from && shown !== null ? <Tooltip text={from}>{numeral}</Tooltip> : numeral}
      {note && <span class={s.note}>{note}</span>}
    </div>
  );
}

export type Slot = "wanted" | "junk" | "open" | "locked";

const SLOT_WORDS: Record<Slot, string> = { wanted: "wanted", junk: "junk", open: "open", locked: "locked" };

const summary = (side: string, slots: readonly Slot[]): string => {
  const used = slots.filter((x) => x !== "open").length;
  const wanted = slots.filter((x) => x === "wanted").length;
  const locked = slots.filter((x) => x === "locked").length;
  return `${used} of ${slots.length} ${side} used, ${wanted} wanted${locked ? `, ${locked} locked` : ""}`;
};

/** An item's slots as squares, prefixes over suffixes. The one mark that is only Cortex's. */
export function SlotPips({ prefixes, suffixes, words = true }: { prefixes: readonly Slot[]; suffixes: readonly Slot[]; words?: boolean }) {
  const row = (side: string, slots: readonly Slot[]) => (
    <span class={s.pipRow}>
      <span class={s.pips} aria-hidden="true">
        {slots.map((x, i) => (
          <i key={i} class={cx(s.pip, s[x])} title={SLOT_WORDS[x]} />
        ))}
      </span>
      <span class={words ? s.pipWords : "sr-only"}>{summary(side, slots)}</span>
    </span>
  );
  return (
    <span class={s.slotPips}>
      {row("prefixes", prefixes)}
      {row("suffixes", suffixes)}
    </span>
  );
}

/** The product mark: the same six slots, with the wanted ones lit. */
export function SlotMark() {
  return (
    <svg class={s.slotMark} viewBox="0 0 16 10" width="16" height="10" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={(i % 3) * 6} y={i < 3 ? 0 : 6} width="4" height="4" class={i === 0 || i === 3 || i === 4 ? s.lit : s.unlit} />
      ))}
    </svg>
  );
}

const TICKS = 40;

export function ProgressTicks({ label, done, total }: { label: string; done: number; total: number }) {
  const full = total > 0 ? Math.floor((done / total) * TICKS) : 0;
  return (
    <div class={s.ticks} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
      {Array.from({ length: TICKS }, (_, i) => (
        <i key={i} class={cx(s.tick, i < full && s.tickDone, i === full && done > 0 && done < total && s.tickNow)} />
      ))}
    </div>
  );
}
