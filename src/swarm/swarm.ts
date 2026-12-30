// The swarm (BRIEF.md section 9): one light per item state, one draw call for all of them. It is
// told only what is in the event stream. Light and movement come from events; idle is a slow drift.

import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DynamicDrawUsage,
  Group,
  Line,
  LineBasicMaterial,
  LineLoop,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
  ColorManagement,
} from "three";
import type { CraftPath, SolveEvent } from "../stream/events.ts";
import type { StreamListener } from "../stream/player.ts";
import type { GlobeFrame } from "./frame.ts";
import { placeStates, shellRadius } from "./layout.ts";

// Token colours go to the screen as written.
ColorManagement.enabled = false;

const FOV = 28;
const DISTANCE = 6;
const DRIFT = 0.035;
const TILT = 0.36;
const NEVER = -1;
const MAX_SPARKS = 256;
const TRAIL = 7;
const HOP_SECONDS = 0.34;
/** How long a sweep's light takes to reach the next shell out. */
const SHELL_SECONDS = 0.09;
/** Frames slower than this for a second and a half, and fewer lights are drawn. */
const SLOW_FRAME_MS = 24;

const STATE_VERTEX = /* glsl */ `
attribute float aBirth;
attribute float aHot;
attribute float aCore;
uniform float uTime, uSize, uSettled, uFade;
uniform vec3 uUnsolved, uSettledColor, uChanging, uFinished;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float born = smoothstep(0.0, 0.6, uTime - aBirth);
  float since = uTime - aHot;
  float heat = aHot < 0.0 ? 0.0 : exp(-since * 2.2);
  float calm = max(uSettled, aHot < 0.0 ? 0.0 : smoothstep(0.0, 1.6, since));
  vec3 base = mix(mix(uUnsolved, uSettledColor, calm), uFinished, aCore);
  vColor = mix(base, uChanging, heat);
  vec4 centre = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 mv = modelViewMatrix * vec4(position * mix(0.94, 1.0, born), 1.0);
  float near = smoothstep(-1.05, 1.05, mv.z - centre.z);
  float rest = mix(0.7, 0.92, calm) * mix(0.3, 1.0, near);
  vAlpha = born * uFade * max(rest, heat * mix(0.5, 1.0, near));
  gl_PointSize = uSize * mix(0.72, 1.18, near) * (1.0 + heat * 0.9 + aCore * 0.55);
  gl_Position = projectionMatrix * mv;
}`;

const LIGHT_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.25, d) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor * a, a);
}`;

const SPARK_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute float aAlpha;
uniform float uSize;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  gl_PointSize = uSize * mix(0.5, 1.0, aAlpha);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export interface SwarmOptions {
  /** Drawn settled and still: no drift, no sparks, no flashes. */
  still: boolean;
}

export interface SwarmStats {
  /** Mean milliseconds between frames over the last second. */
  frameMs: number;
  lights: number;
  drawn: number;
}

interface Spark {
  points: Vector3[];
  at: number;
  ranOut: boolean;
}

const token = (el: Element, name: string): Color => new Color(getComputedStyle(el).getPropertyValue(name).trim());

export class Swarm implements StreamListener {
  readonly #renderer: WebGLRenderer;
  readonly #scene = new Scene();
  readonly #camera = new PerspectiveCamera(FOV, 1, 0.1, 50);
  readonly #globe = new Group();
  readonly #rings = new Group();
  readonly #uniforms;
  readonly #sparkUniforms = { uSize: { value: 5 } };
  readonly #colors: { ok: Color; out: Color; route: Color; ring: Color };
  readonly #still: boolean;

  #states: Points<BufferGeometry, ShaderMaterial>;
  #capacity = 0;
  #count = 0;
  #codes = new Uint32Array(0);
  #hashes = new Uint32Array(0);
  #position = new Float32Array(0);
  #birth = new Float32Array(0);
  #hot = new Float32Array(0);
  #core = new Float32Array(0);
  #maxMissing = 3;
  #hotDirty = false;

  #waves: { at: number; ids: number[] }[] = [];
  readonly #sparks: Spark[] = [];
  readonly #sparkPoints: Points<BufferGeometry, ShaderMaterial>;
  #route: Line<BufferGeometry, LineBasicMaterial> | null = null;
  #routeStates: number[] = [];

  #time = 0;
  #settling = false;
  #yaw = 0.5;
  #pitch = TILT;
  #spin = 0;
  #width = 1;
  #height = 1;
  #frame: GlobeFrame = { cx: 0.5, cy: 0.5, r: 1 };
  #frameMs = 16;
  #slowFor = 0;
  #share = 1;

  constructor(canvas: HTMLCanvasElement, { still }: SwarmOptions) {
    this.#still = still;
    this.#renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
    this.#renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    const c = (n: string): Color => token(canvas, n);
    this.#colors = { ok: c("--swarm-spark-ok"), out: c("--swarm-spark-out"), route: c("--swarm-route"), ring: c("--border-input") };
    this.#uniforms = {
      uTime: { value: 0 },
      uSize: { value: 3 },
      uSettled: { value: 0 },
      uFade: { value: 1 },
      uUnsolved: { value: c("--swarm-unsolved") },
      uSettledColor: { value: c("--swarm-settled") },
      uChanging: { value: c("--swarm-changing") },
      uFinished: { value: c("--swarm-finished") },
    };
    this.#states = new Points(new BufferGeometry(), new ShaderMaterial({ uniforms: this.#uniforms, vertexShader: STATE_VERTEX, fragmentShader: LIGHT_FRAGMENT, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, premultipliedAlpha: true }));
    this.#states.frustumCulled = false;
    this.#globe.add(this.#states);

    const spark = new BufferGeometry();
    for (const [name, size] of [["position", 3], ["aColor", 3], ["aAlpha", 1]] as const) spark.setAttribute(name, new BufferAttribute(new Float32Array(MAX_SPARKS * TRAIL * size), size).setUsage(DynamicDrawUsage));
    spark.setDrawRange(0, 0);
    this.#sparkPoints = new Points(spark, new ShaderMaterial({ uniforms: this.#sparkUniforms, vertexShader: SPARK_VERTEX, fragmentShader: LIGHT_FRAGMENT, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, premultipliedAlpha: true }));
    this.#sparkPoints.frustumCulled = false;
    this.#globe.add(this.#sparkPoints);

    this.#globe.add(this.#rings);
    this.#drawRings();
    this.#scene.add(this.#globe);
    this.#camera.position.z = DISTANCE;
  }

  // --- The stream -----------------------------------------------------------

  event(e: SolveEvent, live: boolean): void {
    const show = live && !this.#still;
    switch (e.kind) {
      case "start":
        this.#maxMissing = Math.max(1, e.wanted);
        this.#drawRings();
        break;
      case "states":
        this.#addStates(e.codes, e.hashes, show);
        break;
      case "sweep":
        if (e.changed.length > 0) {
          this.#lightUp(e.changed, show);
        }
        break;
      case "simulate":
        if (show) this.#launch(e.paths);
        break;
      case "plan":
        this.#drawRoute(e.route);
        break;
      case "done":
        this.#settling = true;
        if (!show) this.#uniforms.uSettled.value = 1;
        break;
    }
  }

  /** A sweep's changed states, lit from the core outward: a state's cost rests on those nearer to finished. */
  #lightUp(changed: Uint32Array, live: boolean): void {
    const shells = new Map<number, number[]>();
    for (const id of changed) {
      const missing = live ? this.#codes[id]! & 7 : 0;
      const shell = shells.get(missing);
      if (shell) shell.push(id);
      else shells.set(missing, [id]);
    }
    for (const [missing, ids] of shells) this.#waves.push({ at: live ? this.#time + missing * SHELL_SECONDS : 0, ids });
  }

  #moveWaves(): void {
    const due = this.#waves.filter((w) => w.at <= this.#time);
    if (due.length === 0) return;
    this.#waves = this.#waves.filter((w) => w.at > this.#time);
    for (const w of due) for (const id of w.ids) this.#hot[id] = w.at === 0 ? Math.max(0, this.#time - 100) : this.#time;
    this.#hotDirty = true;
  }

  reset(): void {
    this.#waves = [];
    this.#count = 0;
    this.#sparks.length = 0;
    this.#settling = false;
    this.#uniforms.uSettled.value = 0;
    this.#states.geometry.setDrawRange(0, 0);
    this.#routeStates = [];
    this.#route?.geometry.dispose();
    if (this.#route) this.#globe.remove(this.#route);
    this.#route = null;
  }

  #addStates(codes: Uint32Array, hashes: Uint32Array, live: boolean): void {
    const from = this.#count;
    const count = from + codes.length;
    if (count > this.#capacity) this.#grow(count);
    this.#codes.set(codes, from);
    this.#hashes.set(hashes, from);
    placeStates(codes, hashes, this.#maxMissing, this.#position, from);
    for (let i = from; i < count; i++) {
      this.#birth[i] = live ? this.#time + ((i - from) / codes.length) * 0.25 : -10;
      this.#hot[i] = NEVER;
      this.#core[i] = (this.#codes[i]! & 7) === 0 ? 1 : 0;
    }
    this.#count = count;
    for (const name of ["position", "aBirth", "aHot", "aCore"]) this.#states.geometry.getAttribute(name).needsUpdate = true;
    this.#fitSize();
  }

  #grow(need: number): void {
    this.#capacity = Math.max(need, this.#capacity * 2, 4096);
    const more = <T extends Float32Array | Uint32Array>(old: T, size: number): T => {
      const next = new (old.constructor as new (n: number) => T)(this.#capacity * size);
      next.set(old);
      return next;
    };
    this.#codes = more(this.#codes, 1);
    this.#hashes = more(this.#hashes, 1);
    this.#position = more(this.#position, 3);
    this.#birth = more(this.#birth, 1);
    this.#hot = more(this.#hot, 1);
    this.#core = more(this.#core, 1);
    this.#states.geometry.dispose();
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(this.#position, 3));
    g.setAttribute("aBirth", new BufferAttribute(this.#birth, 1));
    g.setAttribute("aHot", new BufferAttribute(this.#hot, 1).setUsage(DynamicDrawUsage));
    g.setAttribute("aCore", new BufferAttribute(this.#core, 1));
    this.#states.geometry = g;
  }

  // --- Sparks: a sample of the simulated crafts -------------------------------------

  #launch(paths: readonly CraftPath[]): void {
    paths.forEach((p, i) => {
      if (this.#sparks.length >= MAX_SPARKS) return;
      const points = p.states.map((id) => this.#at(id));
      if (points.length > 1) this.#sparks.push({ points, at: this.#time + i * 0.02, ranOut: p.ranOut !== null });
    });
  }

  #moveSparks(): void {
    const g = this.#sparkPoints.geometry;
    const pos = g.getAttribute("position") as BufferAttribute;
    const col = g.getAttribute("aColor") as BufferAttribute;
    const alpha = g.getAttribute("aAlpha") as BufferAttribute;
    let n = 0;
    const v = new Vector3();
    for (let i = this.#sparks.length - 1; i >= 0; i--) {
      const s = this.#sparks[i]!;
      const hops = s.points.length - 1;
      const age = (this.#time - s.at) / HOP_SECONDS;
      const over = age - hops;
      if (over > 2) {
        this.#sparks.splice(i, 1);
        continue;
      }
      const c = over < 0 ? this.#uniforms.uFinished.value : s.ranOut ? this.#colors.out : this.#colors.ok;
      for (let k = 0; k < TRAIL; k++) {
        const at = Math.min(hops, age - k * 0.07);
        if (at < 0) continue;
        const hop = Math.min(hops - 1, Math.floor(at));
        const f = at - hop;
        const ease = f * f * (3 - 2 * f);
        v.lerpVectors(s.points[hop]!, s.points[hop + 1]!, ease);
        pos.setXYZ(n, v.x, v.y, v.z);
        col.setXYZ(n, c.r, c.g, c.b);
        alpha.setX(n, (1 - k / TRAIL) * (over > 0 ? Math.max(0, 1 - over / 2) : 0.9));
        n++;
      }
    }
    g.setDrawRange(0, n);
    pos.needsUpdate = col.needsUpdate = alpha.needsUpdate = true;
  }

  // --- Lines ------------------------------------------------------------------------

  #drawRoute(states: readonly number[]): void {
    this.#routeStates = [...states];
    if (states.length < 2) return;
    const curve = new CatmullRomCurve3(states.map((id) => this.#at(id)), false, "centripetal");
    const g = new BufferGeometry().setFromPoints(curve.getPoints(160));
    this.#route = new Line(g, new LineBasicMaterial({ color: this.#colors.route, transparent: true, opacity: 0, depthTest: false }));
    this.#globe.add(this.#route);
  }

  /** The shells as hairlines: the only thing drawn before there are states. */
  #drawRings(): void {
    for (const r of [...this.#rings.children] as LineLoop[]) {
      r.geometry.dispose();
      this.#rings.remove(r);
    }
    for (let m = 1; m <= this.#maxMissing; m++) {
      const r = shellRadius(m, this.#maxMissing);
      const ring = Array.from({ length: 128 }, (_, i) => new Vector3(Math.cos((i / 128) * Math.PI * 2) * r, 0, Math.sin((i / 128) * Math.PI * 2) * r));
      this.#rings.add(new LineLoop(new BufferGeometry().setFromPoints(ring), new LineBasicMaterial({ color: this.#colors.ring, transparent: true, opacity: 0.26, depthTest: false })));
    }
  }

  // --- Frame ---------------------------------------------------------------------------

  resize(width: number, height: number, frame: GlobeFrame): void {
    this.#width = Math.max(1, width);
    this.#height = Math.max(1, height);
    this.#frame = frame;
    this.#renderer.setSize(this.#width, this.#height, false);
    this.#camera.aspect = this.#width / this.#height;
    // The globe has radius 1. Scale it to the radius asked for, then slide the picture to its centre.
    const unit = this.#height / 2 / Math.tan(((FOV / 2) * Math.PI) / 180) / DISTANCE;
    this.#globe.scale.setScalar(frame.r / unit);
    this.#camera.setViewOffset(this.#width, this.#height, this.#width / 2 - frame.cx, this.#height / 2 - frame.cy, this.#width, this.#height);
    this.#fitSize();
  }

  /** Fewer lights are bigger lights, so a small craft still reads. */
  #fitSize(): void {
    const ratio = this.#renderer.getPixelRatio();
    const size = (this.#frame.r / 300) * Math.min(5.4, Math.max(1.6, 310 / Math.sqrt(Math.max(1, this.#count * this.#share))));
    this.#uniforms.uSize.value = Math.max(1.4, size) * ratio;
    this.#uniforms.uFade.value = this.#count > 40_000 ? 0.62 : 1;
    this.#sparkUniforms.uSize.value = Math.max(3, (this.#frame.r / 300) * 5.5) * ratio;
    this.#states.geometry.setDrawRange(0, Math.floor(this.#count * this.#share));
  }

  /** Turns the globe by a drag, in screen pixels. */
  turn(dx: number, dy: number): void {
    this.#yaw += dx / this.#frame.r;
    this.#pitch = Math.min(1.35, Math.max(-1.35, this.#pitch + dy / this.#frame.r));
    this.#spin = 0;
  }

  /** Lets go of a drag at this speed, in pixels a second. */
  release(speed: number): void {
    this.#spin = this.#still ? 0 : speed / this.#frame.r;
  }

  render(ms: number): void {
    const dt = Math.min(0.1, ms / 1000);
    this.#time += dt;
    this.#frameMs += (ms - this.#frameMs) * 0.05;
    this.#watchSpeed(ms);
    if (!this.#still) this.#yaw += dt * (DRIFT + this.#spin);
    this.#spin *= Math.exp(-dt * 2.4);
    if (this.#settling) this.#uniforms.uSettled.value = Math.min(1, this.#uniforms.uSettled.value + dt / 1.2);
    if (this.#route) this.#route.material.opacity = Math.min(0.9, this.#route.material.opacity + (this.#still ? 1 : dt * 1.4));
    this.#moveWaves();
    if (this.#hotDirty) {
      this.#states.geometry.getAttribute("aHot").needsUpdate = true;
      this.#hotDirty = false;
    }
    this.#uniforms.uTime.value = this.#time;
    this.#globe.rotation.set(this.#pitch, this.#yaw, 0, "XYZ");
    this.#moveSparks();
    this.#renderer.render(this.#scene, this.#camera);
  }

  #watchSpeed(ms: number): void {
    // A long gap is a hidden tab or a stall, not a slow card.
    if (ms > 250 || this.#count < 10_000) return;
    this.#slowFor = this.#frameMs > SLOW_FRAME_MS ? this.#slowFor + ms : 0;
    if (this.#slowFor > 1_500 && this.#share > 0.1) {
      this.#share = Math.max(0.1, this.#share * 0.6);
      this.#slowFor = 0;
      this.#fitSize();
    }
  }

  stats(): SwarmStats {
    return { frameMs: this.#frameMs, lights: this.#count, drawn: Math.floor(this.#count * this.#share) };
  }

  // --- Reading it back -------------------------------------------------------------------

  #at(id: number): Vector3 {
    return new Vector3().fromArray(this.#position, id * 3);
  }

  codeOf(id: number): number {
    return this.#codes[id] ?? 0;
  }

  /** The finished end of the route, or null before there is one. */
  get finish(): number | null {
    return this.#routeStates.at(-1) ?? null;
  }

  screenOf(id: number): { x: number; y: number } | null {
    if (id >= this.#count) return null;
    return this.#project(this.#at(id));
  }

  ringLabel(missing: number): { x: number; y: number } {
    const r = shellRadius(missing, this.#maxMissing);
    // Always the point of the ring nearest the right-hand edge, whatever way the globe has turned.
    return this.#project(new Vector3(Math.cos(this.#yaw) * r, 0, Math.sin(this.#yaw) * r));
  }

  get shells(): number {
    return this.#maxMissing;
  }

  #project(v: Vector3): { x: number; y: number } {
    this.#globe.updateMatrixWorld();
    v.applyMatrix4(this.#globe.matrixWorld).project(this.#camera);
    return { x: ((v.x + 1) / 2) * this.#width, y: ((1 - v.y) / 2) * this.#height };
  }

  /** The light nearest the pointer, front ones first, or null when none is close. */
  pick(x: number, y: number): number | null {
    this.#globe.updateMatrixWorld();
    const m = this.#camera.projectionMatrix.clone().multiply(this.#camera.matrixWorldInverse).multiply(this.#globe.matrixWorld).elements;
    const drawn = Math.floor(this.#count * this.#share);
    let best: number | null = null;
    let bestScore = 14 * 14;
    for (let i = 0; i < drawn; i++) {
      const px = this.#position[i * 3]!;
      const py = this.#position[i * 3 + 1]!;
      const pz = this.#position[i * 3 + 2]!;
      const w = m[3]! * px + m[7]! * py + m[11]! * pz + m[15]!;
      const sx = (((m[0]! * px + m[4]! * py + m[8]! * pz + m[12]!) / w + 1) / 2) * this.#width - x;
      const sy = ((1 - (m[1]! * px + m[5]! * py + m[9]! * pz + m[13]!) / w) / 2) * this.#height - y;
      const score = sx * sx + sy * sy + (w - DISTANCE + 1) * 40;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  dispose(): void {
    this.reset();
    this.#states.geometry.dispose();
    this.#states.material.dispose();
    this.#sparkPoints.geometry.dispose();
    this.#sparkPoints.material.dispose();
    this.#renderer.dispose();
  }
}
