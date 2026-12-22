// node tests/robot-kinematics.mjs — every point of the print must be reachable, inside the
// joint limits, and forward(inverse(p)) must land back on p.
import { FLANGE, LIMITS, forward, inverse } from "../static/js/ascii-robot/kinematics.js";
import { slice } from "../static/js/ascii-robot/toolpath.js";

const reach = FLANGE + 190;
let worst = 0, points = 0;
const min = Array(6).fill(Infinity), max = Array(6).fill(-Infinity);
for (const word of ["JOHAN", "LÓPEZ"]) {
  const { moves, duration } = slice(word);
  console.log(word, `${moves.length} moves, ${duration.toFixed(1)} s`);
  for (const { from, to, t0 } of [...moves, { from: [470, 0, 360], to: [470, 0, 360], t0: 0 }]) {
    for (const tip of [from, to]) {
      for (const sway of [-0.1, 0, 0.1]) {
        const a = [0.12, -tip[1] / 1100 + sway, -1];
        const q = inverse(tip, a, reach);
        if (!q) throw new Error(`unreachable: ${tip}`);
        const { tool: m } = forward(q);
        const n = Math.hypot(...a);
        const back = [3, 7, 11].map((i) => m[i] + m[i - 3] * reach);
        worst = Math.max(worst, ...back.map((v, i) => Math.abs(v - tip[i])),
          ...[0, 4, 8].map((k, i) => Math.abs(m[k] - a[i] / n)));
        q.forEach((v, i) => {
          if (v < LIMITS[i][0] || v > LIMITS[i][1]) throw new Error(`axis ${i + 1} limit at ${tip}`);
          min[i] = Math.min(min[i], v); max[i] = Math.max(max[i], v);
        });
        points++;
      }
    }
  }
}
console.log(`${points} poses OK, worst error ${worst.toExponential(1)}`);
min.forEach((v, i) => console.log(`axis ${i + 1}: ${(v * 57.2958).toFixed(0)} .. ${(max[i] * 57.2958).toFixed(0)} deg`));
