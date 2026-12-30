import type { ComponentChildren } from "preact";
import { useEffect, useId, useState } from "preact/hooks";
import { cx } from "../cx.ts";
import { Button } from "./controls.tsx";
import { SlotMark } from "./readouts.tsx";
import s from "./frame.module.css";

export type SolveStatus = { kind: "idle" } | { kind: "solving"; seconds: number } | { kind: "solved"; seconds: number } | { kind: "error" };

export interface TopBarProps {
  league: string;
  patch: string;
  /** DD/MM/YYYY */
  dataDate: string | null;
  priceDate: string | null;
  status: SolveStatus;
  /** Says so in words wherever the sample stream is on screen. */
  sample?: boolean;
  onProfile?: () => void;
  /** Set when a newer build is waiting. Loads it. */
  onUpdate?: () => void;
}

const statusText = (st: SolveStatus): string => {
  switch (st.kind) {
    case "idle":
      return "Ready";
    case "solving":
      return `Solving, ${st.seconds.toFixed(1)} s`;
    case "solved":
      return `Solved in ${st.seconds.toFixed(1)} s`;
    case "error":
      return "Stopped";
  }
};

function Clock() {
  const read = (): string => new Date().toLocaleTimeString("en-AU", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const [time, set] = useState(read);
  useEffect(() => {
    const t = setInterval(() => set(read()), 5_000);
    return () => clearInterval(t);
  }, []);
  return <time class={s.num}>{time}</time>;
}

export function TopBar({ league, patch, dataDate, priceDate, status, sample, onProfile, onUpdate }: TopBarProps) {
  return (
    <header class={s.topbar}>
      <p class={s.mark}>
        <SlotMark />
        Cortex
      </p>
      <p>
        <span class={s.wideOnly}>Solo self-found, </span>
        {league} <span class={s.num}>{patch}</span>
      </p>
      <p>
        Game data <span class={s.num}>{dataDate ?? "not loaded"}</span>
      </p>
      <p>
        Prices <span class={s.num}>{priceDate ?? "not loaded"}</span>
      </p>
      {sample && <p class={s.sample}>Sample stream, not a real solve</p>}
      <p class={cx(s.status, status.kind === "solving" && s.working, status.kind === "error" && s.failed)}>{statusText(status)}</p>
      <span role="status" class="sr-only">
        {status.kind === "solving" ? "Solving" : status.kind === "solved" ? "Solved" : status.kind === "error" ? "The solve stopped" : ""}
      </span>
      {onUpdate && (
        <Button variant="text" onClick={onUpdate}>
          Load the new version
        </Button>
      )}
      {onProfile && (
        <Button variant="text" onClick={onProfile}>
          Profile
        </Button>
      )}
      <span class={s.wideOnly}>
        <Clock />
      </span>
    </header>
  );
}

export interface PanelProps {
  label: string;
  /** A short number or word at the right of the label. */
  readout?: ComponentChildren;
  state?: "filled" | "loading" | "error";
  /** One line saying what goes here and how. Shown in place of the body. */
  empty?: string | undefined;
  error?: string | undefined;
  class?: string | undefined;
  /** Lets a scrolling body be reached and moved with the keyboard. */
  scrolls?: boolean;
  children?: ComponentChildren;
}

export function Panel({ label, readout, state = "filled", empty, error, class: cls, scrolls, children }: PanelProps) {
  const id = useId();
  return (
    <section class={cx(s.panel, cls)} aria-labelledby={id} aria-busy={state === "loading" || undefined}>
      <div class={s.head}>
        <h2 id={id} class={s.label}>
          {label}
        </h2>
        {readout !== undefined && <span class={s.readout}>{readout}</span>}
      </div>
      <div class={cx(s.body, scrolls && s.scrolls)} {...(scrolls ? { tabIndex: 0, role: "group", "aria-label": label } : {})}>
        {state === "error" ? <p class={s.error}>{error}</p> : state === "loading" ? <p class={s.empty}>Loading</p> : empty ? <p class={s.empty}>{empty}</p> : children}
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer class={s.footer}>
      <p>Not affiliated with or endorsed by Grinding Gear Games</p>
      <a href="https://github.com/cameronsinclairplp-del/poe-cortex/blob/main/LICENSE">MIT licence</a>
      <a href="https://github.com/cameronsinclairplp-del/poe-cortex/blob/main/docs/data-audit-3.30.md">How the data was checked</a>
    </footer>
  );
}
