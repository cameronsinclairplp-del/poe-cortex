// The swarm without WebGL. Kept apart so a browser that cannot run three.js never downloads it.

import { unpackState } from "../stream/events.ts";
import type { GlobeFrame } from "./frame.ts";
import { placeStates } from "./layout.ts";

const TILT = 0.36;

/** For a browser with no WebGL: the settled swarm as one flat picture. */
export function drawStill(canvas: HTMLCanvasElement, codes: Uint32Array, hashes: Uint32Array, maxMissing: number, frame: GlobeFrame): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const ratio = Math.min(2, devicePixelRatio);
  canvas.width = canvas.clientWidth * ratio;
  canvas.height = canvas.clientHeight * ratio;
  ctx.scale(ratio, ratio);
  const settled = getComputedStyle(canvas).getPropertyValue("--swarm-settled");
  const finished = getComputedStyle(canvas).getPropertyValue("--swarm-finished");
  const pos = new Float32Array(codes.length * 3);
  placeStates(codes, hashes, maxMissing, pos);
  const [cos, sin] = [Math.cos(TILT), Math.sin(TILT)];
  for (let i = 0; i < codes.length; i++) {
    const [x, y, z] = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
    const depth = y * sin + z * cos;
    ctx.globalAlpha = 0.25 + 0.35 * (depth + 1);
    ctx.fillStyle = unpackState(codes[i]!).missing === 0 ? finished : settled;
    ctx.fillRect(frame.cx + x * frame.r, frame.cy - (y * cos - z * sin) * frame.r, 1.5, 1.5);
  }
}
