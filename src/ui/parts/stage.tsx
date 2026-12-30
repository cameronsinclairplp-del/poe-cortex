import type { Swarm as SwarmType, SwarmStats } from "../../swarm/swarm.ts";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { ROLES, type SolveEvent } from "../../stream/events.ts";
import type { Player } from "../../stream/player.ts";
import { ROLE_NAMES, type CrewMember, type CrewStatus, type View } from "../../stream/view.ts";
import type { RoleId } from "../../stream/events.ts";
import { globeFrame, type GlobeFrame } from "../../swarm/frame.ts";
import { describeState } from "../../swarm/layout.ts";
import { drawStill } from "../../swarm/still.ts";
import { count, cx } from "../cx.ts";
import { useReducedMotion } from "../motion.ts";
import { Button, Dialog } from "./controls.tsx";
import s from "./stage.module.css";

// ---------------------------------------------------------------------------
// Crew
// ---------------------------------------------------------------------------

const STATUS_WORDS: Record<CrewStatus, string> = { idle: "waiting", working: "working", done: "done", flagged: "has a flag" };

export function CrewFeed({ crew }: { crew: Record<RoleId, CrewMember> }) {
  const before = useRef(crew);
  const [said, say] = useState("");
  useEffect(() => {
    const changed = ROLES.filter((r) => crew[r].status !== before.current[r].status).map((r) => `${ROLE_NAMES[r]} ${STATUS_WORDS[crew[r].status]}`);
    before.current = crew;
    if (changed.length > 0) say(changed.join(", "));
  }, [crew]);
  return (
    <>
      <ul class={s.crew} aria-label="Crew">
        {ROLES.map((r) => (
          <li key={r} class={cx(s.member, s[crew[r].status])}>
            <span class={s.dot} aria-hidden="true" />
            <span class={s.role}>{ROLE_NAMES[r]}</span>
            <span class={s.line}>{crew[r].line || "Waiting"}</span>
          </li>
        ))}
      </ul>
      <span class="sr-only" aria-live="polite">
        {said}
      </span>
    </>
  );
}

interface Room {
  row: number;
  width: number;
  top: number;
  foot: number;
  compact: boolean;
}
/** On a phone the crew steps aside and the swarm takes the width. */
const roomFor = (width: number, height: number): Room =>
  width < 600 ? { row: 0, width: 0, top: 0, foot: 176, compact: true } : width < 900 || height < 600 ? { row: 37, width: 224, top: 16, foot: 104, compact: true } : { row: 48, width: 272, top: 24, foot: 72, compact: false };

/** One line from each crew member to the near edge of the globe. Working lines carry light. */
function CrewLines({ crew, frame, room }: { crew: Record<RoleId, CrewMember>; frame: GlobeFrame; room: Room }) {
  const left = room.width;
  return (
    <>
      {ROLES.map((r, i) => {
        const y = room.top + i * room.row + 8;
        const angle = Math.PI + ((i - (ROLES.length - 1) / 2) / (ROLES.length - 1)) * 1.7;
        const x2 = frame.cx + Math.cos(angle) * frame.r * 1.03;
        const y2 = frame.cy - Math.sin(angle) * frame.r * 1.03;
        const bend = (x2 - left) * 0.55;
        const d = `M${left} ${y}C${left + bend} ${y} ${x2 - bend} ${y2} ${x2} ${y2}`;
        return (
          <g key={r} class={cx(s.feed, s[crew[r].status])}>
            <path class={s.wire} d={d} />
            <path class={s.pulse} d={d} pathLength={100} />
            <circle class={s.node} cx={x2} cy={y2} r={1.5} />
          </g>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------
// Swarm stage
// ---------------------------------------------------------------------------

export interface SwarmStageProps {
  player: Player;
  view: View;
  /** Force the picture used when there is no WebGL. */
  fallback?: boolean;
  onStats?: (s: SwarmStats) => void;
  emptyText?: string;
}

const hasWebGL = (): boolean => {
  try {
    return document.createElement("canvas").getContext("webgl2") !== null;
  } catch {
    return false;
  }
};

/** The most wanted mods an item can be missing: three prefixes and three suffixes. */
const RINGS = 6;

/** What the swarm shows, in words, for anyone who cannot see it. */
function swarmText(v: View): string {
  switch (v.phase) {
    case "empty":
      return "The swarm is empty";
    case "error":
      return "The solve stopped, and the swarm with it";
    case "enumerating":
    case "tables":
      return `${count(v.states)} item states counted, one light each`;
    case "solving":
      return `Sweep ${v.sweep} over ${count(v.states)} item states. The lights whose value moved are lit`;
    case "simulating":
      return `${count(v.crafts.done)} simulated crafts run through ${count(v.states)} item states`;
    case "settled":
      return `Settled: ${count(v.states)} item states, with the route lit from your item to a finished one`;
  }
}

export function SwarmStage({ player, view, fallback = false, onStats, emptyText = "Paste an item to start" }: SwarmStageProps) {
  const reduced = useReducedMotion();
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flat = useRef<HTMLCanvasElement>(null);
  const swarm = useRef<SwarmType | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [webgl] = useState(() => hasWebGL());
  const [origin, setOrigin] = useState<number | null>(null);
  const [hover, setHover] = useState<{ id: number; code: number } | null>(null);
  const [drawn, setDrawn] = useState<{ lights: number; drawn: number } | null>(null);
  const [about, setAbout] = useState(false);
  const plan = useRef<{ moves: string[]; best: Uint16Array } | null>(null);
  const marks = useRef<Record<string, HTMLElement | null>>({});
  const useFlat = fallback || !webgl;

  const room = roomFor(size.width, size.height);
  const frame = globeFrame(size.width, size.height, room.width, room.foot);
  const live = useRef({ frame, size, hover, origin, onStats });
  live.current = { frame, size, hover, origin, onStats };

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const read = (): void => setSize({ width: el.clientWidth, height: el.clientHeight });
    read();
    const watch = new ResizeObserver(read);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The item's own state and the plan, for the labels. Same stream, same playhead.
  useEffect(
    () =>
      player.subscribe({
        event(e: SolveEvent) {
          if (e.kind === "origin") setOrigin(e.state);
          if (e.kind === "plan") plan.current = { moves: e.moves, best: e.best };
        },
        reset() {
          setOrigin(null);
          setHover(null);
          plan.current = null;
        },
      }),
    [player],
  );

  // WebGL
  useEffect(() => {
    if (useFlat || !canvas.current) return;
    const el = canvas.current;
    let frameId = 0;
    let gone = false;
    let leave: (() => void) | undefined;
    void import("../../swarm/swarm.ts").then(({ Swarm }) => {
      if (gone) return;
      const sw = new Swarm(el, { still: reduced });
      swarm.current = sw;
      sw.resize(live.current.size.width, live.current.size.height, live.current.frame);
      leave = player.subscribe(sw);
      let last = performance.now();
      let told = 0;
      const put = (name: string, at: { x: number; y: number } | null): void => {
        const m = marks.current[name];
        if (!m) return;
        m.style.visibility = at ? "visible" : "hidden";
        if (at && m.dataset["side"] !== undefined) {
          // Labels lean away from the middle, and do not flicker when a light crosses it.
          const off = at.x - live.current.frame.cx;
          if (at.x < 128) m.dataset["side"] = "right";
          else if (Math.abs(off) > 12) m.dataset["side"] = off < 0 ? "left" : "right";
        }
        if (at) m.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      };
      const step = (now: number): void => {
        frameId = requestAnimationFrame(step);
        sw.render(now - last);
        last = now;
        const { origin: o, hover: h } = live.current;
        put("origin", o === null ? null : sw.screenOf(o));
        put("finish", sw.finish === null ? null : sw.screenOf(sw.finish));
        put("hover", h === null ? null : sw.screenOf(h.id));
        for (let m = 1; m <= RINGS; m++) put(`ring${m}`, m <= sw.shells ? sw.ringLabel(m) : null);
        if (now - told > 500) {
          told = now;
          const st = sw.stats();
          live.current.onStats?.(st);
          setDrawn((d) => (d?.lights === st.lights && d.drawn === st.drawn ? d : { lights: st.lights, drawn: st.drawn }));
        }
      };
      frameId = requestAnimationFrame(step);
    });
    return () => {
      gone = true;
      cancelAnimationFrame(frameId);
      leave?.();
      swarm.current?.dispose();
      swarm.current = null;
    };
  }, [player, reduced, useFlat]);

  useEffect(() => {
    swarm.current?.resize(size.width, size.height, frame);
  }, [size]);

  // No WebGL: one flat picture, drawn again when the states or the size change.
  useEffect(() => {
    if (!useFlat || !flat.current || size.width === 0) return;
    const codes: number[] = [];
    const hashes: number[] = [];
    let wanted = 3;
    const leave = player.subscribe({
      event(e) {
        if (e.kind === "start") wanted = e.wanted;
        if (e.kind === "states") for (let i = 0; i < e.codes.length; i++) {
          codes.push(e.codes[i]!);
          hashes.push(e.hashes[i]!);
        }
        if (e.kind === "done" && flat.current) drawStill(flat.current, Uint32Array.from(codes), Uint32Array.from(hashes), wanted, frame);
      },
      reset() {
        codes.length = hashes.length = 0;
      },
    });
    return () => void leave();
  }, [player, useFlat, size]);

  // Drag to turn, with a little carry. Move to read a light.
  const drag = useRef<{ x: number; y: number; t: number; speed: number } | null>(null);
  const down = (e: PointerEvent): void => {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, speed: 0 };
    setHover(null);
  };
  const move = (e: PointerEvent): void => {
    const sw = swarm.current;
    if (!sw) return;
    const d = drag.current;
    if (d) {
      const dx = e.clientX - d.x;
      sw.turn(dx, e.clientY - d.y);
      const dt = Math.max(1, e.timeStamp - d.t);
      drag.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, speed: d.speed * 0.6 + (dx / dt) * 1000 * 0.4 };
      return;
    }
    const box = (e.currentTarget as Element).getBoundingClientRect();
    const id = sw.pick(e.clientX - box.left, e.clientY - box.top);
    setHover((h) => (id === null ? null : h?.id === id ? h : { id, code: sw.codeOf(id) }));
  };
  const up = (e: PointerEvent): void => {
    if (drag.current && e.timeStamp - drag.current.t < 80) swarm.current?.release(drag.current.speed);
    drag.current = null;
  };

  const mark = (name: string) => (el: HTMLElement | null): void => {
    marks.current[name] = el;
  };
  const move1 = hover && plan.current ? plan.current.moves[plan.current.best[hover.id] ?? 0] : null;
  const playing = player.playing.value;
  const realMs = player.now.value.realMs;
  const nothing = view.phase === "empty" && !playing;
  const sampled = drawn && drawn.drawn < drawn.lights ? `Drawing ${count(drawn.drawn)} of ${count(drawn.lights)} lights to keep up. ` : "";
  const sparks = view.crafts.drawn > 0 ? ` Sparks are 1 in ${Math.round(view.crafts.done / view.crafts.drawn)} simulated crafts.` : "";

  return (
    <div ref={stage} class={cx(s.stage, room.compact && s.compact, room.width === 0 && s.phone)} style={{ "--crew-row": `${room.row}px`, "--crew-width": `${room.width}px`, "--crew-top": `${room.top}px` }}>
      {useFlat ? <canvas key="flat" ref={flat} class={s.canvas} aria-hidden="true" /> : <canvas key="gl" ref={canvas} class={cx(s.canvas, s.turns)} aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => setHover(null)} />}

      <svg class={s.wires} width={size.width} height={size.height} aria-hidden="true">
        {room.width > 0 && size.width > 0 && <CrewLines crew={view.crew} frame={frame} room={room} />}
      </svg>

      <CrewFeed crew={view.crew} />

      {!useFlat && (
        <div class={s.marks} aria-hidden="true">
          {Array.from({ length: RINGS }, (_, i) => i + 1).map((m) => (
            <span key={m} ref={mark(`ring${m}`)} class={s.ring}>
              {frame.r < 280 ? m : `${m} missing`}
            </span>
          ))}
          <Callout refTo={mark("finish")} label="Finished" side="left" />
          {origin !== null && <Callout refTo={mark("origin")} label="Your item" side="right" />}
          {hover && <Callout refTo={mark("hover")} label={describeState(hover.code)} detail={move1 ? `Best move: ${move1}` : undefined} side="right" raised />}
        </div>
      )}

      {nothing && <p class={s.start} style={{ left: `${frame.cx}px`, top: `${frame.cy}px` }}>{emptyText}</p>}
      {view.phase === "error" && <p class={cx(s.start, s.stopped)} style={{ left: `${frame.cx}px`, top: `${frame.cy}px` }}>{view.error}</p>}
      <p class="sr-only">{swarmText(view)}</p>

      <div class={s.foot}>
        <dl class={s.readouts}>
          <div>
            <dt>States</dt>
            <dd>{view.states > 0 ? count(view.states) : "–"}</dd>
          </div>
          <div>
            <dt>Sweep</dt>
            <dd>{view.sweep > 0 ? view.sweep : "–"}</dd>
          </div>
          <div>
            <dt>Biggest change</dt>
            <dd>{view.change === null ? "–" : view.change.toFixed(3)}</dd>
          </div>
        </dl>
        <p class={s.legend}>
          {useFlat && !nothing ? "This browser cannot draw the moving swarm, so this is a still. " : ""}
          {sampled}
          Each light is one state your item can be in. Finished ones are the core, and each shell out is one more wanted mod missing.{sparks}
        </p>
        <div class={s.playback}>
          <Button variant="text" onClick={() => setAbout(true)}>
            How this works
          </Button>
          {playing && realMs !== null && <span>Replaying the solve ({(realMs / 1000).toFixed(1)} s real)</span>}
          {playing ? (
            <Button variant="quiet" onClick={() => player.skip()}>
              Skip
            </Button>
          ) : (
            realMs !== null && !reduced && !useFlat && (
              <Button variant="quiet" onClick={() => player.replay()}>
                Replay
              </Button>
            )
          )}
        </div>
      </div>

      <Dialog open={about} title="How this works" onClose={() => setAbout(false)}>
        <p>The solver counts every state your item can be in, then works out the best move in each one. Every light, line and number here comes from that work. It runs in this browser.</p>
        <p>The crew are ten parts of the solver, each with one job. No AI model runs here.</p>
        <p>The answer shows as soon as it is known. The swarm is a slowed replay beside it.</p>
      </Dialog>
    </div>
  );
}

export function Callout({ refTo, label, detail, side, raised }: { refTo?: (el: HTMLElement | null) => void; label: string; detail?: string | undefined; side: "left" | "right"; raised?: boolean }) {
  return (
    <span ref={refTo} class={cx(s.callout, raised && s.raised)} data-side={side}>
      <span class={s.leader} />
      <span class={s.calloutText}>
        {label}
        {detail && <span class={s.calloutDetail}>{detail}</span>}
      </span>
    </span>
  );
}
