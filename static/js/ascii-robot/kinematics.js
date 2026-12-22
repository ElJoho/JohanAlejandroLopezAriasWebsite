// Kinematics of an ABB IRB 140 (millimetres, radians, z up, base at origin).
// Axes 4, 5 and 6 meet at one point (a spherical wrist), so the inverse
// problem splits in two closed-form halves: axes 1-3 place the wrist centre,
// axes 4-6 orient the tool.

export const D1 = 352;    // floor -> axis 2
export const A1 = 70;     // axis 1 -> axis 2, horizontally
export const UPPER = 360; // axis 2 -> axis 3
export const FORE = 380;  // axis 3 -> wrist centre
export const FLANGE = 65; // wrist centre -> mounting flange

const deg = Math.PI / 180;
// Total ranges are ABB's; the split around zero is the usual one for this arm.
export const LIMITS = [
  [-180, 180], [-90, 110], [-230, 50], [-200, 200], [-120, 120], [-400, 400],
].map((pair) => pair.map((v) => v * deg));

// 3x4 transforms, row-major: [r00 r01 r02 tx, r10 ...]
export function mul(a, b) {
  const m = new Array(12);
  for (let r = 0; r < 12; r += 4) {
    for (let c = 0; c < 4; c++) {
      m[r + c] = a[r] * b[c] + a[r + 1] * b[4 + c] + a[r + 2] * b[8 + c]
        + (c === 3 ? a[r + 3] : 0);
    }
  }
  return m;
}
export const move = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export function rotX(t) {
  const c = Math.cos(t), s = Math.sin(t);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
}
export function rotY(t) {
  const c = Math.cos(t), s = Math.sin(t);
  return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
}
export function rotZ(t) {
  const c = Math.cos(t), s = Math.sin(t);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}

/** Joint angles -> the frame of every link, base first, flange-side last. */
export function forward(q) {
  const base = move(0, 0, 0);
  const body = rotZ(q[0]);
  const upper = mul(mul(body, move(A1, 0, D1)), rotY(q[1]));
  const elbow = mul(mul(upper, move(0, 0, UPPER)), rotY(q[2]));
  const wrist = mul(mul(elbow, move(FORE, 0, 0)), rotX(q[3]));
  const hand = mul(wrist, rotY(q[4]));
  const tool = mul(hand, rotX(q[5]));
  return { base, body, upper, elbow, wrist, hand, tool };
}

/**
 * Tool tip + approach direction -> joint angles, or null when out of reach.
 * `reach` is the distance from the wrist centre to the tip.
 */
export function inverse(tip, approach, reach) {
  const n = Math.hypot(...approach);
  const a = approach.map((v) => v / n);
  const [wx, wy, wz] = tip.map((v, i) => v - a[i] * reach);

  // Axes 1-3: a two-link arm in the vertical plane through the wrist centre.
  const q1 = Math.atan2(wy, wx);
  const r = Math.hypot(wx, wy) - A1, h = wz - D1;
  const d = Math.hypot(r, h);
  const cosB = (UPPER ** 2 + d * d - FORE ** 2) / (2 * UPPER * d);
  if (Math.abs(cosB) > 1) return null;
  const q2 = Math.atan2(r, h) - Math.acos(cosB); // elbow-up solution
  const pitch = Math.atan2(UPPER * Math.cos(q2) - h, r - UPPER * Math.sin(q2));

  // Axes 4-6: what rotation is left once the first three have done theirs?
  // The tool's third axis is kept pointing away from the base.
  const k = a[0];
  let z = [1 - k * a[0], -k * a[1], -k * a[2]];
  const zn = Math.hypot(...z);
  z = z.map((v) => v / zn);
  const y = [z[1] * a[2] - z[2] * a[1], z[2] * a[0] - z[0] * a[2], z[0] * a[1] - z[1] * a[0]];
  const R = mul(rotZ(q1), rotY(pitch));
  const local = (v, c) => R[c] * v[0] + R[4 + c] * v[1] + R[8 + c] * v[2];
  const q4 = Math.atan2(local(a, 1), -local(a, 2));
  const q5 = Math.acos(Math.max(-1, Math.min(1, local(a, 0))));
  const q6 = Math.atan2(local(y, 0), local(z, 0));
  return [q1, q2, pitch - q2, q4, q5, q6];
}
