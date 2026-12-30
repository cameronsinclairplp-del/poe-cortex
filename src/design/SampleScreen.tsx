// The main screen run from the sample stream, at the pace a real solve would send it. For the look
// check. Options in the address: ?lights=150000, ?seed=8, ?show=empty, ?show=error, ?fps.

import { useEffect, useMemo, useState } from "preact/hooks";
import { Player } from "../stream/player.ts";
import { sampleStream } from "../stream/sample.ts";
import type { SwarmStats } from "../swarm/swarm.ts";
import { MainScreen } from "../ui/MainScreen.tsx";
import type { SolveStatus } from "../ui/parts/frame.tsx";
import { SAMPLE_ITEM, SAMPLE_TARGET, sampleStash } from "./sampleInputs.ts";
import s from "./design.module.css";

const options = new URLSearchParams(typeof location === "undefined" ? "" : location.search);

export function SampleScreen() {
  const show = options.get("show");
  const player = useMemo(() => new Player(), []);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [stats, setStats] = useState<SwarmStats | null>(null);

  useEffect(() => {
    if (show === "empty") return;
    const lights = Math.min(150_000, Math.max(200, Number(options.get("lights")) || 4_812));
    let events = sampleStream({ seed: Number(options.get("seed")) || 7, states: lights });
    if (show === "error") {
      const cut = events.findIndex((e) => e.kind === "table");
      events = [...events.slice(0, cut), { kind: "error", t: events[cut]!.t, message: "This target needs more than 150,000 states. Drop a mod, or raise a lowest tier." }];
    }
    const start = performance.now();
    let next = 0;
    let told = 0;
    const timer = setInterval(() => {
      const t = performance.now() - start;
      while (next < events.length && events[next]!.t <= t) player.push(events[next++]!);
      if (t - told > 100) setElapsed((told = t));
      if (next === events.length) clearInterval(timer);
    }, 16);
    return () => clearInterval(timer);
  }, []);

  const now = player.now.value;
  const status: SolveStatus =
    now.phase === "error" ? { kind: "error" } : now.realMs !== null ? { kind: "solved", seconds: now.realMs / 1000 } : elapsed === null ? { kind: "idle" } : { kind: "solving", seconds: elapsed / 1000 };
  const empty = show === "empty";
  const typical = now.needs[0]?.typical ?? null;
  const stash = sampleStash(typical).map((r) => (r.ingredient in counts ? { ...r, have: counts[r.ingredient]! } : r));

  return (
    <>
      <MainScreen
        player={player}
        item={empty ? null : SAMPLE_ITEM}
        target={empty ? [] : SAMPLE_TARGET}
        stash={empty || !now.answer ? [] : stash}
        onStash={(name, have) => setCounts((c) => ({ ...c, [name]: have }))}
        status={status}
        league="Covens"
        patch="3.30"
        dataDate="28/12/2026"
        priceDate="30/12/2026"
        sample
        onStats={setStats}
      />
      {options.has("fps") && stats && (
        <p class={s.fps}>
          {(1000 / stats.frameMs).toFixed(0)} frames a second, {stats.drawn.toLocaleString("en-AU")} of {stats.lights.toLocaleString("en-AU")} lights
        </p>
      )}
    </>
  );
}
