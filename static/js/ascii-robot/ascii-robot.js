// <ascii-robot words="JOHAN LÓPEZ">: an ABB IRB 140 with an extruder on its
// flange, 3D-printing each word in turn, drawn with characters.

import { FLANGE, forward, inverse, move } from "./kinematics.js";
import { AsciiRenderer, box, frustum, plate } from "./renderer.js";
import { BED_X, DEPTH, LAYER, slice } from "./toolpath.js";

const NOZZLE = 190;               // flange -> nozzle tip
const REACH = FLANGE + NOZZLE;
const PARK = [470, 0, 360];       // where the tip waits between words
const MOVE_TIME = 1.4, HOLD = 5, DISSOLVE = 1.2; // seconds
const COOLING = 1.6;              // seconds for plastic to lose its glow
const FRAME = 1000 / 30;

// Everything the robot can cover on screen, in mm from the camera target:
// the whole print, for every cursor position, plus a margin.
const VIEW = { left: -520, right: 470, top: -510, bottom: 565 };
const CHAR = 12;                  // character height, in mm at the target
const FLOOR = { z: -14, tile: 400, fade: [2000, 4200], material: 2 };

// Material index -> dark / mid / light colour.
const [ROBOT, TOOL, BED, PLASTIC] = [0, 1, 2, 3];
const HEAT_STEPS = 6;             // PLASTIC is cold, PLASTIC + 5 just extruded
const HOT = [[190, 50, 10], [255, 110, 40], [255, 205, 120]];
const COLD = [[48, 48, 50], [92, 91, 90], [255, 255, 255]];
const MATERIALS = [
  [[112, 38, 14], [255, 87, 34], [255, 171, 132]],
  [[70, 74, 78], [140, 146, 150], [225, 228, 230]],
  [[58, 61, 65], [74, 78, 82], [92, 96, 100]],
  ...Array.from({ length: HEAT_STEPS }, (_, i) => COLD.map((stop, s) =>
    stop.map((v, k) => v + (HOT[s][k] - v) * i / (HEAT_STEPS - 1)))),
];

// Outer shapes are approximated by eye; the joint positions are the real ones.
const ROBOT_PARTS = [
  ["base", ROBOT, box(-170, 150, -140, 140, 0, 45)],
  ["base", ROBOT, frustum("z", 45, 135, 165, 118)],
  ["body", ROBOT, frustum("z", 172, 128, 235, 128)],
  ["body", ROBOT, plate([-15, 250, 100], [70, 352, 92], -88, 88)],
  ["body", TOOL, frustum("y", -112, 58, 112, 58, [352, 70])],
  ["upper", ROBOT, plate([0, 0, 78], [0, 360, 62], -58, 58)],
  ["elbow", ROBOT, frustum("y", -86, 66, 86, 66)],
  ["elbow", TOOL, frustum("y", -98, 38, 98, 38)],
  ["elbow", ROBOT, box(-125, 0, -52, 52, -48, 56)],
  ["elbow", ROBOT, frustum("x", 40, 64, 290, 46)],
  ["wrist", ROBOT, plate([-85, 0, 46], [0, 0, 42], -40, 40)],
  ["wrist", TOOL, frustum("y", -48, 26, 48, 26)],
  ["hand", ROBOT, frustum("x", 20, 38, 55, 34)],
  ["tool", TOOL, frustum("x", 55, 36, 68, 36)],
  ["tool", TOOL, box(68, 132, -36, 36, -36, 36)],                       // motor
  ...[138, 152, 166, 180].map((x) => ["tool", TOOL, frustum("x", x, 28, x + 7, 28)]), // heatsink
  ["tool", TOOL, box(194, 220, -26, 26, -20, 20)],                      // heater block
  ["tool", PLASTIC + HEAT_STEPS - 1, frustum("x", 220, 16, REACH, 4)],  // nozzle
];
const IDENTITY = move(0, 0, 0);
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Lean the tool a little as it goes, which puts axes 4 and 6 to work. */
const approach = ([, y], t) => [0.12, -y / 1100 + 0.1 * Math.sin(t * 0.8), -1];

class AsciiRobot extends HTMLElement {
  connectedCallback() {
    this.canvas = this.appendChild(document.createElement("canvas"));
    this.renderer = new AsciiRenderer(this.canvas, MATERIALS);
    this.jobs = this.getAttribute("words").split(" ").map(slice);
    this.job = 0;
    this.time = MOVE_TIME + this.jobs[0].duration * 0.45; // open mid-print
    this.look = [0, 0];
    this.aim = [0, 0];
    this.still = matchMedia("(prefers-reduced-motion: reduce)");

    new ResizeObserver(() => this.#resize()).observe(this);
    new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      this.#wake();
    }).observe(this);
    this.still.addEventListener("change", () => this.#wake());
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") return; // scrolling shouldn't spin it
      this.aim = [e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1];
    }, { passive: true });
  }

  #resize() {
    const { clientWidth: w, clientHeight: h } = this;
    if (!w || !h) return;
    // The canvas fills the element, but CSS can reserve a share of its left
    // side for text (--clear-left, 0 to 1); the robot fits in what remains.
    const clear = parseFloat(getComputedStyle(this).getPropertyValue("--clear-left")) || 0;
    const scale = Math.min(w * (1 - clear) / (VIEW.right - VIEW.left),
      h / (VIEW.bottom - VIEW.top));
    this.renderer.resize(w, h, Math.max(6, CHAR * scale));
    const dpr = this.canvas.width / w;
    this.frame = {
      scale: scale * dpr,
      centre: [
        (w * (1 + clear) / 2 - scale * (VIEW.left + VIEW.right) / 2) * dpr,
        (h - scale * VIEW.bottom) * dpr, // stand on the bottom edge
      ],
    };
    this.#paint();
    this.#wake();
  }

  /** (Re)start the loop. Hidden tabs already get no animation frames. */
  #wake() {
    cancelAnimationFrame(this.raf);
    if (!this.visible || !this.renderer.cols) return;
    if (this.still.matches) {
      this.time = MOVE_TIME + this.jobs[this.job].duration * 0.999;
      this.#paint();
      return;
    }
    let last = performance.now();
    const tick = (now) => {
      this.raf = requestAnimationFrame(tick);
      if (now - last < FRAME - 2) return;
      this.time += Math.min(0.1, (now - last) / 1000);
      last = now;
      this.look = mix(this.look, this.aim, 0.08);
      this.#paint();
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** Nozzle position at the current time, plus print clock and fade-out. */
  #state() {
    let { moves, duration } = this.jobs[this.job];
    const cycle = MOVE_TIME + duration + MOVE_TIME + HOLD + DISSOLVE;
    if (this.time >= cycle) {
      this.time -= cycle;
      this.job = (this.job + 1) % this.jobs.length;
      ({ moves, duration } = this.jobs[this.job]);
    }
    const t = this.time - MOVE_TIME;
    if (t < 0) return { t, gone: 0, tip: mix(PARK, moves[0].from, smooth(1 + t / MOVE_TIME)) };
    if (t < duration) {
      const m = moves.find((step) => step.t1 > t);
      return { t, gone: 0, tip: mix(m.from, m.to, (t - m.t0) / (m.t1 - m.t0)) };
    }
    const after = t - duration;
    return {
      t,
      gone: Math.max(0, (after - MOVE_TIME - HOLD) / DISSOLVE),
      tip: mix(moves.at(-1).to, PARK, smooth(Math.min(1, after / MOVE_TIME))),
    };
  }

  #paint() {
    const r = this.renderer;
    const { t, tip, gone } = this.#state();
    r.begin({
      target: [300, 0, 350],
      yaw: 0.44 + this.look[0] * 0.22,
      pitch: 0.13 + this.look[1] * 0.1,
      distance: 2400,
      ...this.frame,
    });

    r.draw(box(BED_X - 75, BED_X + 75, -350, 350, -14, 0), IDENTITY, BED, 0.1);

    const q = inverse(tip, approach(tip, this.time), REACH);
    if (q) this.frames = forward(q); // unreachable: hold the last good pose
    for (const [link, material, mesh] of ROBOT_PARTS) {
      r.draw(mesh, this.frames[link], material, material >= PLASTIC ? 0.7 : 0);
    }

    for (const step of this.jobs[this.job].moves) {
      const { t0, t1, from, to, bead } = step;
      if (t0 >= t) break;
      if (!bead) continue;
      const end = t < t1 ? tip : to;
      const heat = Math.exp(-Math.max(0, t - t1) / COOLING);
      const top = from[2];
      const mesh = step.mesh ?? box(BED_X - DEPTH / 2, BED_X + DEPTH / 2,
        Math.min(from[1], end[1]), Math.max(from[1], end[1]), top - LAYER, top);
      if (end === to) step.mesh = mesh; // finished beads never change again
      r.draw(mesh, IDENTITY, PLASTIC + Math.round(heat * (HEAT_STEPS - 1)), 0.35 + 0.4 * heat);
    }

    const noise = (col, row) => (Math.sin(col * 12.9898 + row * 78.233) * 43758.5453 % 1 + 1) % 1;
    r.end({
      floor: FLOOR,
      hide: gone > 0 && ((material, col, row) => material >= PLASTIC && noise(col, row) < gone),
    });
  }
}

customElements.define("ascii-robot", AsciiRobot);
