// Where the globe sits on the stage. The crew's lines and the swarm both use it, so they meet.

export interface GlobeFrame {
  cx: number;
  cy: number;
  r: number;
}

/** `left` is the width the crew takes at the left, `foot` the height the readouts take below. */
export function globeFrame(width: number, height: number, left: number, foot: number): GlobeFrame {
  const w = Math.max(1, width - left);
  const h = Math.max(1, height - foot);
  return { cx: left + w * 0.52, cy: h * 0.52, r: Math.max(20, Math.min(w * 0.44, h * 0.44)) };
}
