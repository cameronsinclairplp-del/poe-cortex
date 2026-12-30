// Every part of the screen, alone, in every state. The numbers are the sample stream's, not a solve.

import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { SolveEvent } from "../stream/events.ts";
import { Player } from "../stream/player.ts";
import { sampleStream } from "../stream/sample.ts";
import { emptyView, foldEvents, type CrewStatus, type Phase } from "../stream/view.ts";
import { chanceText, count } from "../ui/cx.ts";
import { CheckFlag, MethodTable, NextStepCard, RouteLadder } from "../ui/parts/answer.tsx";
import { Button, Dialog, NumberField, SegmentedControl, Toast, Tooltip } from "../ui/parts/controls.tsx";
import { OddsCurve, Tape } from "../ui/parts/deck.tsx";
import { Footer, Panel, TopBar } from "../ui/parts/frame.tsx";
import { ItemCard, ModRow, PasteZone, TargetList } from "../ui/parts/item.tsx";
import { ModPicker } from "../ui/parts/picker.tsx";
import { ProgressTicks, SlotMark, SlotPips, StatReadout } from "../ui/parts/readouts.tsx";
import { CrewFeed, SwarmStage } from "../ui/parts/stage.tsx";
import { NeedsTable, SourceNote, StashRow } from "../ui/parts/stash.tsx";
import { usePlayerClock } from "../ui/usePlayer.ts";
import { SAMPLE_ITEM, SAMPLE_FAMILIES } from "./sampleInputs.ts";
import s from "./design.module.css";

const EVENTS = sampleStream({ seed: 7 });
const SETTLED = foldEvents(EVENTS);
const ANSWER = SETTLED.answer!;

function Part({ name, wide, children }: { name: string; wide?: boolean; children: ComponentChildren }) {
  return (
    <section class={s.part} id={name.toLowerCase().replace(/ /g, "-")}>
      <h2 class={s.partName}>{name}</h2>
      <div class={wide ? s.wide : s.states}>{children}</div>
    </section>
  );
}

function State({ name, double, children }: { name: string; double?: boolean; children: ComponentChildren }) {
  return (
    <div class={double ? s.double : s.state}>
      <p class={s.stateName}>{name}</p>
      <div class={s.example}>{children}</div>
    </div>
  );
}

/** The part of the stream that has arrived at each phase. */
function eventsAt(phase: Phase): SolveEvent[] {
  if (phase === "empty") return [];
  if (phase === "settled") return EVENTS;
  if (phase === "error") {
    const cut = EVENTS.findIndex((e) => e.kind === "table");
    return [...EVENTS.slice(0, cut), { kind: "error", t: EVENTS[cut]!.t, message: "This target needs more than 150,000 states. Drop a mod, or raise a lowest tier." }];
  }
  const after: Partial<Record<Phase, SolveEvent["kind"]>> = { enumerating: "table", tables: "sweep", solving: "answer", simulating: "critic" };
  return EVENTS.slice(0, EVENTS.findIndex((e) => e.kind === after[phase]));
}

function StageStates() {
  const [phase, setPhase] = useState<Phase | "flat">("settled");
  const player = useMemo(() => new Player(), []);
  usePlayerClock(player);
  useEffect(() => {
    player.clear();
    for (const e of eventsAt(phase === "flat" ? "settled" : phase)) player.push(e);
    // Finished states show their end. The ones part-way play up to where they stop.
    if (phase === "settled" || phase === "flat" || phase === "error") player.skip();
  }, [phase]);
  return (
    <>
      <SegmentedControl
        label="Stage state"
        value={phase}
        onChange={setPhase}
        options={[
          { value: "empty", label: "Empty" },
          { value: "enumerating", label: "Counting" },
          { value: "tables", label: "Rolling" },
          { value: "solving", label: "Solving" },
          { value: "simulating", label: "Simulating" },
          { value: "settled", label: "Settled" },
          { value: "error", label: "Error" },
          { value: "flat", label: "No WebGL" },
        ]}
      />
      <div class={s.stage}>
        <SwarmStage player={player} view={player.show.value} fallback={phase === "flat"} />
      </div>
    </>
  );
}

const crewIn = (status: CrewStatus) => {
  const crew = structuredClone(status === "done" ? SETTLED.crew : emptyView().crew);
  if (status !== "done") for (const m of Object.values(crew)) Object.assign(m, { status, line: { idle: "", working: "Sweep 12, change 0.041", flagged: "Off until its odds are confirmed" }[status] });
  return crew;
};

export function DesignPage() {
  const [amount, setAmount] = useState<number | null>(24);
  const [pane, setPane] = useState("route");
  const [dialog, setDialog] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [first, ...rest] = ANSWER.route;
  const unconfirmed = SETTLED.checks.find((c) => c.result !== "passed");
  const curve = { points: SETTLED.curve, of: SETTLED.curveOf!, typical: SETTLED.needs[0]!.typical, ninety: SETTLED.needs[0]!.ninety };

  return (
    <div class={s.page}>
      <header class={s.top}>
        <h1 class={s.title}>
          <SlotMark /> Cortex parts
        </h1>
        <p>Every part in every state, filled from the sample stream. None of these numbers come from a real solve</p>
        <a href={`${import.meta.env.BASE_URL}design/screen/`}>See them together on the main screen</a>
      </header>
      <main>
        <Part name="Stage" wide>
          <StageStates />
        </Part>

        <Part name="Crew">
          {(["idle", "working", "done", "flagged"] as const).map((status) => (
            <State key={status} name={status}>
              <div class={s.crew}>
                <CrewFeed crew={crewIn(status)} />
              </div>
            </State>
          ))}
        </Part>

        <Part name="Next step">
          <State name="Waiting">
            <NextStepCard answer={null} checking={false} checks={[]} waiting="Working out the best next step" />
          </State>
          <State name="Known, still being checked">
            <NextStepCard answer={ANSWER} checking checks={[]} waiting="" />
          </State>
          <State name="Checked">
            <NextStepCard answer={ANSWER} checking={false} checks={SETTLED.checks.filter((c) => c.result === "passed")} waiting="" />
          </State>
          <State name="Checked, with a flag">
            <NextStepCard answer={ANSWER} checking={false} checks={SETTLED.checks} waiting="" />
          </State>
        </Part>

        <Part name="Route and methods">
          <State name="First step is next">
            <RouteLadder route={ANSWER.route} current={first!.id} />
          </State>
          <State name="Later step is next">
            <RouteLadder route={ANSWER.route} current={rest[0]?.id ?? null} />
          </State>
          <State name="Methods">
            <MethodTable rows={SETTLED.methods} />
          </State>
          <State name="Methods, too close to call">
            <MethodTable rows={SETTLED.methods.map((m) => (m.best ? m : { ...m, close: (m.chance ?? 0) > 0, chance: (m.chance ?? 0) > 0 ? (ANSWER.chance ?? 0) - 0.004 : 0 }))} />
          </State>
        </Part>

        <Part name="Check flag">
          <State name="Not confirmed">{unconfirmed && <CheckFlag check={unconfirmed} />}</State>
          <State name="Failed">
            <CheckFlag check={{ name: "The simulation disagrees with the solve", result: "failed", detail: "51.3% solved, 44.0% simulated. Do not trust this route" }} />
          </State>
        </Part>

        <Part name="Item">
          <State name="Filled">
            <ItemCard item={SAMPLE_ITEM} />
          </State>
          <State name="Mod rows">
            <ModRow mod={{ side: "prefix", text: "+165 to maximum Life", tier: 2, standing: "wanted" }} />
            <ModRow mod={{ side: "suffix", text: "+35 to Strength", tier: 4, standing: "junk" }} />
            <ModRow mod={{ side: "suffix", text: "+31% to Cold Resistance", tier: 4, standing: "wanted", flags: ["crafted"] }} />
            <ModRow mod={{ side: "prefix", text: "+165 to maximum Life", tier: 2, standing: "wanted", flags: ["fractured", "locked"] }} />
            <ModRow mod={{ side: "suffix", text: "+37% to Fire Resistance", tier: 3, standing: "plain", outOfReach: "No method here can roll this" }} />
          </State>
          <State name="Paste, empty">
            <PasteZone onImport={() => setDialog(true)} />
          </State>
          <State name="Paste, not read">
            <PasteZone error="Line 9 was not read: +4 to something. Copy the item with Ctrl+Alt+C and paste it again" />
          </State>
        </Part>

        <Part name="Target">
          <State name="Default, met, grouped, over the cap">
            <TargetList
              onRemove={() => setToast("Target removed")}
              picks={[
                { id: "a", mods: ["Maximum life"], need: 1, minTier: 1, met: false },
                { id: "b", mods: ["Fire resistance"], need: 1, minTier: 4, met: true },
                { id: "c", mods: ["Cold resistance", "Lightning resistance", "Chaos resistance"], need: 2, minTier: 4, met: false },
                { id: "d", mods: ["Strength"], need: 1, minTier: 3, met: false, overCap: "Four suffixes wanted, and an item holds three" },
              ]}
            />
          </State>
          <State name="Picker" double>
            <div class={s.picker}>
              <ModPicker families={SAMPLE_FAMILIES} ilvl={84} picked={new Map([["FireResistance|suffix|FireResistance", 2]])} onPick={(_, t) => setToast(`Added ${t.text}`)} />
            </div>
          </State>
          <State name="Picker, loading">
            <ModPicker families={null} ilvl={84} />
          </State>
        </Part>

        <Part name="Stash and needs">
          <State name="Enough, short, not entered, switched off">
            <StashRow row={{ ingredient: "Chaos Orb", have: 200, need: 40 }} onChange={() => {}} />
            <StashRow row={{ ingredient: "Deafening Essence of Greed", have: amount, need: 41 }} onChange={setAmount} />
            <StashRow row={{ ingredient: "Orb of Annulment", have: null, need: 3 }} onChange={() => {}} />
            <StashRow row={{ ingredient: "Orb of Alteration", have: 900, need: null, off: true }} />
          </State>
          <State name="Needs">
            <NeedsTable needs={SETTLED.needs} />
          </State>
          <State name="Source, checked">
            <SourceNote source={{ text: "Essences drop from imprisoned monsters in maps", cite: null, checked: "30/12/2026" }} />
          </State>
          <State name="Source, not checked">
            <SourceNote source={{ text: "Where this drops goes here", cite: null, checked: null }} />
          </State>
        </Part>

        <Part name="Crafts and odds">
          <State name="Tape, empty">
            <Tape rows={[]} crafts={{ done: 0, drawn: 0 }} />
          </State>
          <State name="Tape">
            <div class={s.deck}>
              <Tape rows={SETTLED.tape} crafts={SETTLED.crafts} />
            </div>
          </State>
          <State name="Curve, empty">
            <OddsCurve {...curve} points={[]} have={null} />
          </State>
          <State name="Curve">
            <div class={s.deck}>
              <OddsCurve {...curve} have={amount} />
            </div>
          </State>
        </Part>

        <Part name="Readouts">
          <State name="Display">
            <StatReadout label="Chance of finishing" value={ANSWER.chance} format={chanceText} size="display" from="From the solve, checked by 20,000 simulated crafts" />
          </State>
          <State name="No value yet">
            <StatReadout label="Typical use" value={null} format={count} note="Shows once there is a route" />
          </State>
          <State name="Slots">
            <SlotPips prefixes={["wanted", "junk", "open"]} suffixes={["locked", "wanted", "open"]} />
          </State>
          <State name="Progress">
            <ProgressTicks label="Simulated crafts" done={7} total={20} />
          </State>
        </Part>

        <Part name="Controls">
          <State name="Buttons">
            <div class={s.row}>
              <Button variant="primary" size="md">
                Solve
              </Button>
              <Button>Replay</Button>
              <Button variant="text">Show all</Button>
              <Button busy>Solving</Button>
              <Button disabled>Skip</Button>
            </div>
          </State>
          <State name="Number field">
            <div class={s.row}>
              <NumberField label="How many" value={amount} onChange={setAmount} />
              <NumberField label="Off" value={3} disabled />
              <NumberField label="Wrong" value={null} invalid="Whole numbers only" />
            </div>
          </State>
          <State name="Segmented control">
            <SegmentedControl
              label="Example"
              value={pane}
              onChange={setPane}
              options={[
                { value: "route", label: "Route" },
                { value: "methods", label: "Methods" },
              ]}
            />
          </State>
          <State name="Tooltip, dialog, message">
            <div class={s.row}>
              <Tooltip text="Junk is a mod you did not ask for">
                <button type="button" class={s.hint}>
                  Junk
                </button>
              </Tooltip>
              <Button onClick={() => setDialog(true)}>Open dialog</Button>
              <Button onClick={() => setToast("Saved")}>Show message</Button>
            </div>
          </State>
        </Part>

        <Part name="Frame" wide>
          <TopBar league="Covens" patch="3.30" dataDate={null} priceDate={null} status={{ kind: "idle" }} />
          <TopBar league="Covens" patch="3.30" dataDate="28/12/2026" priceDate="30/12/2026" status={{ kind: "solving", seconds: 2.1 }} />
          <TopBar league="Covens" patch="3.30" dataDate="28/12/2026" priceDate="30/12/2026" status={{ kind: "solved", seconds: 3.1 }} sample />
          <TopBar league="Covens" patch="3.30" dataDate="28/12/2026" priceDate="30/12/2026" status={{ kind: "error" }} />
          <div class={s.states}>
            <Panel label="Panel, empty" empty="One line saying what goes here and how" />
            <Panel label="Panel, loading" state="loading" />
            <Panel label="Panel, filled" readout="4,812">
              The body
            </Panel>
            <Panel label="Panel, error" state="error" error="The class file did not load. Check your connection, then reload" />
          </div>
        </Part>
      </main>
      <Footer />
      <Dialog open={dialog} title="Import from Path of Building" onClose={() => setDialog(false)}>
        <p>Paste an export code. It is read in this browser and goes nowhere else</p>
      </Dialog>
      <Toast message={toast} onGone={() => setToast(null)} />
    </div>
  );
}
