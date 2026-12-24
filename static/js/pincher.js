// The robot arm that brings the search window down and takes it away: the
// PhantomX Pincher of /articles/phantomx-pincher-sorting-kit/, hanging from the
// ceiling and seen from the side. Its shapes and distances are those of the 3D
// model, in millimetres. Each part is drawn with its joint at 0,0 and the arm
// straight down; x points to the front of the robot.

const LINK = 99.5; // shoulder to elbow, and elbow to wrist
const HAND = 92;   // wrist to where the fingers hold, 1 cm from their tips

const DRAWING = `
<svg class="pincher" aria-hidden="true">
  <defs>
    <g id="pincher-horn">
      <circle class="pincher__line" r="4"/>
      <path class="pincher__screw" d="M-8 0h.01M8 0h.01M0-8v.01M0 8v.01"/>
    </g>
    <g id="pincher-servo">
      <path class="pincher__part" d="M-13-2V7.5a4 4 0 0 0 4 4H9a4 4 0 0 0 4-4V-2h1.5v-1.5H16V-10h-1.5v-1.5H16V-18h-1.5v-1.5H16V-26h-1.5v-1.5H16V-34h-1.5v-1.5H13V-37H-13v1.5h-1.5v1.5H-16v6.5h1.5v1.5H-16v6.5h1.5v1.5H-16v6.5h1.5v1.5H-16v6.5h1.5V-2Z"/>
      <path class="pincher__line" d="M-10.3-11V-20H10.3V-11M0-11V-20M-10-23h6v-6M10-23h-6v-6"/>
      <path class="pincher__pin" d="M-7-15.5h.01M-5-15.5h.01M-3-15.5h.01M3-15.5h.01M5-15.5h.01M7-15.5h.01"/>
      <path class="pincher__part" d="M-12.5-35v6l3 3h3l3-3v-1.5h7v1.5l3 3h3l3-3v-6Z"/>
      <path class="pincher__hole" d="M-8-29.5h.01M8-29.5h.01"/>
    </g>
    <g id="pincher-link">
      <use href="#pincher-servo" y="99.5"/>
      <path class="pincher__part" d="M-12.5 52.5h25v12h-25Z"/>
      <path class="pincher__line" d="M-12.5 56.5h25M-12.5 60.5h25"/>
      <path class="pincher__part" d="M-14 53V22L-10.9-1.7A11 11 0 0 1 10.9-1.7L14 22V53Z"/>
      <path class="pincher__line" d="M-14 47.5H-5v-2H5v2h9"/>
      <path class="pincher__hole" d="M-8 16h.01M8 16h.01M-8 32h.01M8 32h.01"/>
      <use href="#pincher-horn"/>
    </g>
    <g id="pincher-motor">
      <path class="pincher__part" d="M-38.5-14l2-2H9.5l2 2v30H-36.5l-2-2v-4H-37v-20h-1.5Z"/>
      <path class="pincher__line" d="M-37-11H-3v-5M-27-11v-5M-19-11v-5M-11-11v-5M-37 11H-3v5M-27 11v5M-19 11v5M-11 11v5"/>
    </g>
  </defs>
  <g>
    <path class="pincher__part" d="M-29-900h31v795h-31ZM-50-105h73v35h-73Z"/>
    <use href="#pincher-motor" y="-54"/>
    <use href="#pincher-servo"/>
    <g>
      <use href="#pincher-link"/>
      <g>
        <use href="#pincher-link"/>
        <g>
          <path class="pincher__part" d="M-11.5 65h23v37h-23Z"/>
          <path class="pincher__line" d="M-9.5 102V68h19v34"/>
          <use href="#pincher-motor" y="45.5"/>
          <path class="pincher__part" d="M-20 63.5h40V66h-40Z"/>
          <path class="pincher__part" d="M-12.5 26.5v6l3 3h3l3-3V31h7v1.5l3 3h3l3-3v-6Z"/>
          <path class="pincher__part" d="M-12.5 27V11L-10.9-1.7A11 11 0 0 1 10.9-1.7L12.5 11V27Z"/>
          <path class="pincher__line" d="M-12.5 21.5H-5v-3H5v3h7.5"/>
          <path class="pincher__hole" d="M-8 16h.01M8 16h.01M-8 32h.01M8 32h.01"/>
          <use href="#pincher-horn"/>
        </g>
      </g>
    </g>
  </g>
</svg>`;

// Where the shoulder ends up, in millimetres from the point the hand holds, and
// the angle of the hand from straight down, in radians. Beside the window, the
// robot faces left; without room for that, it hangs above it and faces right.
// The base stops at `ready`, a moment from 0 to 1, and the arm does the rest.
// All the way, each joint stays within the limits of the real one.
const BESIDE = { facing: -1, x: 224, y: -38, lean: 0.86, ready: 0.42 };
const ABOVE = { facing: 1, x: 236, y: -76, lean: 0.7, ready: 0.55 };

const LOWER = 850, RAISE = 450; // ms
const STILL = matchMedia("(prefers-reduced-motion: reduce)");

/** 0 until `from`, 1 after `to`, and between them a quick start and a soft stop. */
const ramp = (t, from, to) => {
  const x = Math.min(1, Math.max(0, (t - from) / (to - from))) ** 0.65;
  return x * x * (3 - 2 * x);
};

export class Pincher {
  /** `payload` is what the arm carries. It is drawn over it, in the same
   * parent, which covers the screen. */
  constructor(payload) {
    payload.insertAdjacentHTML("afterend", DRAWING);
    this.payload = payload;
    [this.base, this.upper, this.fore, this.hand] =
      payload.nextElementSibling.querySelectorAll(":scope > g, :scope > g g");
    this.t = this.to = 0; // the moment, and where it is going: 0 is away, 1 is here
    new ResizeObserver(() => this.place()).observe(payload.parentElement);
  }

  /** Brings the payload (1) or takes it away (0), from wherever it is. The
   * promise is kept on arrival. Asking twice for the same thing skips the rest. */
  move(to) {
    if (STILL.matches || to === this.to) this.t = to;
    this.to = to;
    cancelAnimationFrame(this.frame);
    return new Promise((arrived) => {
      let last = performance.now();
      const step = (now) => {
        const passed = Math.max(0, now - last);
        last = now;
        this.t = to ? Math.min(1, this.t + passed / LOWER) : Math.max(0, this.t - passed / RAISE);
        this.place();
        if (this.t === to) arrived();
        else if (this.to === to) this.frame = requestAnimationFrame(step);
      };
      step(last);
    });
  }

  /** Puts everything where it belongs at this moment. */
  place() {
    const { payload, t } = this;
    const { offsetLeft: left, offsetTop: top, offsetWidth: width } = payload;
    if (!width) { // closed, so the next time starts from the top
      this.t = this.to = 0;
      return;
    }
    const stage = payload.parentElement;
    const bar = payload.clientTop + payload.firstElementChild.offsetHeight;
    const scale = Math.min(top / 105, 1.35); // px per mm
    const right = left + width;
    const { facing, x, y, lean, ready } =
      stage.clientWidth - right > 280 * scale ? BESIDE : ABOVE;
    const grip = facing < 0 ? right : right - 26 * scale;

    // Both start above the screen, equally far from their place.
    const base = (1 - ramp(t, 0, ready)) * (top + bar);
    const lift = (1 - ramp(t, 0, 0.78)) * (top + bar);
    payload.style.transform = `translateY(${-lift}px)`;
    this.reach(scale, facing, lean,
      [grip - facing * x * scale, top + y * scale - base], [grip, top - lift]);

    // It brings just the bar; the rest unrolls from it at the end.
    const open = ramp(t, 0.7, 1);
    payload.style.clipPath = open === 1 ? "" :
      `inset(-7rem -7rem calc(${1 - open} * (100% - ${bar}px) - ${open} * 7rem))`;
    stage.style.setProperty("--dim", ramp(t, 0, 0.4));
  }

  /** Inverse kinematics: two joints take the wrist where it has to be and the
   * third one keeps the hand at its angle. */
  reach(scale, facing, lean, shoulder, grip) {
    const x = (grip[0] - shoulder[0]) * facing / scale - HAND * Math.sin(lean);
    const y = (grip[1] - shoulder[1]) / scale - HAND * Math.cos(lean);
    // Both links are equally long, so they make an isosceles triangle with the
    // line from the shoulder to the wrist.
    const line = Math.atan2(x, y);
    const bend = Math.acos(Math.min(1, Math.hypot(x, y) / (2 * LINK)));
    const turn = (part, at, angle) =>
      part.setAttribute("transform", `translate(0 ${at}) rotate(${-angle * 180 / Math.PI})`);
    this.base.setAttribute("transform", `translate(${shoulder}) scale(${facing * scale} ${scale})`);
    turn(this.upper, 0, line - bend);
    turn(this.fore, LINK, 2 * bend);
    turn(this.hand, LINK, lean - line - bend);
  }
}
