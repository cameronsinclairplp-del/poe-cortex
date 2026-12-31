import { useState } from "preact/hooks";
import type { Player } from "../stream/player.ts";
import type { SwarmStats } from "../swarm/swarm.ts";
import { MethodTable, NextStepCard, RouteLadder } from "./parts/answer.tsx";
import { Button, SegmentedControl } from "./parts/controls.tsx";
import { OddsCurve, Tape } from "./parts/deck.tsx";
import { Footer, Panel, TopBar, type SolveStatus } from "./parts/frame.tsx";
import { ItemCard, PasteZone, TargetList } from "./parts/item.tsx";
import type { ItemView, TargetView } from "./views.ts";
import { SwarmStage } from "./parts/stage.tsx";
import { FossilTable, NeedsTable, StashList, type StashView } from "./parts/stash.tsx";
import { count, cx } from "./cx.ts";
import { usePlayerClock } from "./usePlayer.ts";
import s from "./MainScreen.module.css";

export interface MainScreenProps {
  player: Player;
  item: ItemView | null;
  itemError?: string | null;
  target: readonly TargetView[];
  stash: readonly StashView[];
  onStash?: (ingredient: string, have: number | null) => void;
  onPaste?: (text: string) => void;
  onImport?: () => void;
  onFresh?: () => void;
  /** Opens the target picker. Left out until there is a base to pick from. */
  onTarget?: () => void;
  onRemoveTarget?: (id: string) => void;
  onProfile?: () => void;
  onUpdate?: () => void;
  skipReplay?: boolean;
  status: SolveStatus;
  league: string;
  patch: string;
  dataDate: string | null;
  priceDate: string | null;
  sample?: boolean;
  onStats?: (s: SwarmStats) => void;
}

/** The whole screen. The answer reads `now`, so it never waits for the show; the stage reads `show`. */
export function MainScreen(p: MainScreenProps) {
  usePlayerClock(p.player, p.skipReplay ?? false);
  const now = p.player.now.value;
  const show = p.player.show.value;
  const [pane, setPane] = useState<"route" | "methods">("route");
  const [list, setList] = useState<"needs" | "fossils">("needs");
  const main = now.needs.find((n) => n.ingredient === now.curveOf);
  const have = p.stash.find((r) => r.ingredient === now.curveOf)?.have ?? main?.have ?? null;
  // The needs table follows the counts typed in, not the ones the solve began with.
  const needs = now.needs.map((n) => ({ ...n, have: p.stash.find((r) => r.ingredient === n.ingredient)?.have ?? n.have }));
  // Not every target has fossils that help, so the switch can point at nothing.
  const fossils = list === "fossils" ? now.fossils : null;
  const failed = now.phase === "error";
  const waiting = failed ? "No route: the solve stopped" : now.phase === "empty" ? (p.item ? "Pick a target to see the best next step" : "The best next step shows here once there is an item and a target") : "Working out the best next step";

  return (
    <div class={s.screen}>
      <TopBar league={p.league} patch={p.patch} dataDate={p.dataDate} priceDate={p.priceDate} status={p.status} sample={p.sample ?? false} {...(p.onProfile ? { onProfile: p.onProfile } : {})} {...(p.onUpdate ? { onUpdate: p.onUpdate } : {})} />

      <main class={cx(s.main, !p.item && s.bare)}>
        <h1 class="sr-only">Cortex crafting planner</h1>

        <div class={s.answer}>
          <Panel label="Next step">
            <NextStepCard answer={now.answer} checking={now.checking} checks={now.checks} waiting={waiting} />
          </Panel>
          <Panel
            label={pane === "route" ? "The route" : "Every method"}
            readout={
              now.answer && (
                <SegmentedControl
                  label="Show"
                  value={pane}
                  onChange={setPane}
                  options={[
                    { value: "route", label: "Route" },
                    { value: "methods", label: "Methods" },
                  ]}
                />
              )
            }
            empty={now.answer ? undefined : "Each step, and what to do when it hits or misses"}
          >
            {pane === "route" ? <RouteLadder route={now.answer?.route ?? []} current={now.answer?.route[0]?.id ?? null} /> : <MethodTable rows={now.methods} />}
          </Panel>
        </div>

        <div class={s.inputs}>
          <Panel label="Your item">
            <div class={s.stack}>
              {p.item && <ItemCard item={p.item} />}
              <PasteZone compact={p.item !== null} error={p.itemError ?? null} {...(p.onPaste ? { onPaste: p.onPaste } : {})} {...(p.onImport ? { onImport: p.onImport } : {})} {...(p.onFresh ? { onFresh: p.onFresh } : {})} />
            </div>
          </Panel>
          <Panel label="Target" readout={now.states > 0 && p.target.length > 0 ? `${count(now.states)} item states` : undefined}>
            <div class={s.stack}>
              {p.target.length > 0 ? <TargetList picks={p.target} {...(p.onRemoveTarget ? { onRemove: p.onRemoveTarget } : {})} /> : <p class={s.hint}>Up to four mods this item must have</p>}
              {p.onTarget && (
                <div>
                  <Button variant={p.target.length > 0 ? "text" : "primary"} onClick={p.onTarget}>
                    {p.target.length > 0 ? "Change the target" : "Pick the mods"}
                  </Button>
                </div>
              )}
              {failed && now.error && (
                <p class={s.failed} role="alert">
                  {now.error}
                </p>
              )}
            </div>
          </Panel>
          <Panel label={p.stash.length > 0 ? "Stash, how many you will spend" : "Stash"} empty={p.stash.length === 0 ? "Counts for what the route uses go here. Nothing else is asked for" : undefined}>
            <StashList rows={p.stash} {...(p.onStash ? { onChange: p.onStash } : {})} />
          </Panel>
        </div>

        <section class={s.stage} aria-label="The solve">
          <SwarmStage player={p.player} view={show} {...(p.item ? { emptyText: "Pick a target to start" } : {})} {...(p.onStats ? { onStats: p.onStats } : {})} />
        </section>

        <div class={s.deck}>
          <Panel label="Simulated crafts" readout={show.crafts.done > 0 ? `${count(show.crafts.finished)} of ${count(show.crafts.done)} finished` : undefined} class={s.fill}>
            <Tape rows={show.tape} crafts={show.crafts} />
          </Panel>
          <Panel label={now.curveOf ? `Your odds, by ${now.curveOf} used` : "Your odds"} class={s.fill}>
            <OddsCurve points={now.curve} of={now.curveOf} typical={main?.typical ?? null} ninety={main?.ninety ?? null} have={have} />
          </Panel>
          <Panel
            label={fossils ? "Fossils to look for" : "What you will need"} scrolls={needs.length > 0} empty={needs.length === 0 ? "Typical use, what you are short, and where to get it" : undefined}
            readout={
              now.fossils && needs.length > 0 && (
                <SegmentedControl
                  label="Show" value={list} onChange={setList}
                  options={[
                    { value: "needs", label: "Needs" },
                    { value: "fossils", label: "Fossils" },
                  ]}
                />
              )
            }
          >
            {fossils ? <FossilTable chaos={fossils.chaos} best={fossils.best} /> : <NeedsTable needs={needs} />}
          </Panel>
        </div>
      </main>
      <Footer />
    </div>
  );
}
