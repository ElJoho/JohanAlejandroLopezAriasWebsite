// Turns a word into a printing job: letters stand upright on the bed and are
// sliced into horizontal layers, as a real slicer would do.

export const LETTER_W = 100, GAP = 34, LAYER = 7.5, DEPTH = 26;
export const BED_X = 520;       // distance from the robot base to the letters
const PEN = 13;                 // half the stroke thickness
const PRINT_SPEED = 260, TRAVEL_SPEED = 700; // mm/s

const line = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
function arc(cx, cy, r, from, to) {
  const pts = [];
  for (let i = 0; i <= 12; i++) {
    const t = (from + (to - from) * i / 12) * Math.PI / 180;
    pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return pts.slice(1).map((p, i) => line(...pts[i], ...p));
}
const O = [line(13, 50, 13, 100), line(87, 50, 87, 100),
  ...arc(50, 100, 37, 0, 180), ...arc(50, 50, 37, 180, 360)];

// Stroke font, y up, 100 x 150 per letter. Add a letter here to print it.
const FONT = {
  J: [line(80, 137, 80, 47), ...arc(46.5, 47, 33.5, 0, -165)],
  O,
  "Ó": [...O, line(52, 146, 66, 172)],
  H: [line(13, 13, 13, 137), line(87, 13, 87, 137), line(13, 75, 87, 75)],
  A: [line(13, 13, 50, 137), line(50, 137, 87, 13), line(26, 52, 74, 52)],
  N: [line(13, 13, 13, 137), line(87, 13, 87, 137), line(13, 137, 87, 13)],
  L: [line(15, 137, 15, 13), line(15, 13, 85, 13)],
  P: [line(15, 13, 15, 137), line(15, 137, 52, 137), line(15, 69, 52, 69),
    ...arc(52, 103, 34, -90, 90)],
  E: [line(15, 13, 15, 137), line(15, 137, 83, 137), line(15, 75, 72, 75), line(15, 13, 83, 13)],
  Z: [line(13, 137, 87, 137), line(87, 137, 13, 13), line(13, 13, 87, 13)],
};

function inside(strokes, x, y) {
  return strokes.some(({ x0, y0, x1, y1 }) => {
    const dx = x1 - x0, dy = y1 - y0;
    const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(x - x0 - t * dx, y - y0 - t * dy) <= PEN;
  });
}

/**
 * Slice a word. Returns timed moves {t0, t1, from, to, bead} — a bead is a
 * stretch of plastic, a move without one is travel — and the total duration.
 */
export function slice(word) {
  const letters = [...word];
  const width = letters.length * LETTER_W + (letters.length - 1) * GAP;
  const moves = [];
  let t = 0, at = null;
  const go = (to, speed, bead) => {
    if (at) {
      const dt = Math.hypot(to[0] - at[0], to[1] - at[1], to[2] - at[2]) / speed;
      moves.push({ t0: t, t1: t + dt, from: at, to, bead });
      t += dt;
    }
    at = to;
  };

  for (let layer = 0; ; layer++) {
    const z = (layer + 0.5) * LAYER;
    const runs = [];
    letters.forEach((letter, i) => {
      const left = i * (LETTER_W + GAP) - width / 2;
      let start = null;
      for (let x = 0; x <= LETTER_W + 2; x += 2) {
        const solid = inside(FONT[letter], x, z);
        if (solid && start === null) start = x;
        if (!solid && start !== null) {
          runs.push([left + start, left + x]);
          start = null;
        }
      }
    });
    if (!runs.length) break;
    // Every other layer runs right to left, to avoid a wasted return trip.
    if (layer % 2) runs.reverse().forEach((run) => run.reverse());
    for (const [a, b] of runs) {
      go([BED_X, a, z + LAYER / 2], TRAVEL_SPEED, false);
      go([BED_X, b, z + LAYER / 2], PRINT_SPEED, true);
    }
  }
  return { moves, duration: t };
}
