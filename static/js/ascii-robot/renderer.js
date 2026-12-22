// A tiny software 3D renderer whose pixels are characters: triangles go
// through a z-buffer at 2x2 samples per character cell, then every cell picks
// a glyph by brightness. Glyphs are pre-drawn once per colour into an atlas,
// and only the cells that changed since the last frame are redrawn.

const RAMP = " .,:;-=+*oa#%@";
const SHADES = 8;
const FONT_FAMILY = "ui-monospace, Menlo, Consolas, 'DejaVu Sans Mono', monospace";

/* ---- meshes: convex solids as lists of flat faces ---------------------- */

/** Loft between two outlines (arrays of [x,y,z]) of equal length, capped. */
function loft(a, b) {
  const faces = [a, b];
  a.forEach((p, i) => {
    const j = (i + 1) % a.length;
    faces.push([p, a[j], b[j], b[i]]);
  });
  const all = [...a, ...b];
  const mid = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length);
  return faces.map((pts) => {
    // Newell's method; then flip whatever points at the solid's centre.
    const n = [0, 0, 0];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      n[0] += (p[1] - q[1]) * (p[2] + q[2]);
      n[1] += (p[2] - q[2]) * (p[0] + q[0]);
      n[2] += (p[0] - q[0]) * (p[1] + q[1]);
    });
    const len = Math.hypot(...n) || 1;
    const out = n.reduce((s, v, k) => s + v * (pts[0][k] - mid[k]), 0) < 0 ? -1 : 1;
    return { pts, n: n.map((v) => out * v / len) };
  });
}

const AXES = { x: (u, v, w) => [w, u, v], y: (u, v, w) => [v, w, u], z: (u, v, w) => [u, v, w] };

/** Cone frustum along an axis, from w0 (radius r0) to w1 (radius r1). */
export function frustum(axis, w0, r0, w1, r1 = r0, [cu, cv] = [0, 0], sides = 20) {
  const ring = (w, r) => Array.from({ length: sides }, (_, i) => {
    const t = i / sides * 2 * Math.PI;
    return AXES[axis](cu + r * Math.cos(t), cv + r * Math.sin(t), w);
  });
  return loft(ring(w0, r0), ring(w1, r1));
}

export function box(x0, x1, y0, y1, z0, z1) {
  const at = (z) => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  return loft(at(z0), at(z1));
}

/** A link plate: the belt around two circles in the xz plane, y0..y1 thick. */
export function plate([xa, za, ra], [xb, zb, rb], y0, y1) {
  const dir = Math.atan2(zb - za, xb - xa);
  const lean = Math.acos((ra - rb) / Math.hypot(xb - xa, zb - za));
  const pts = [];
  for (let i = 0; i <= 10; i++) {
    const t = dir + lean + (2 * Math.PI - 2 * lean) * i / 10;
    pts.push([xa + ra * Math.cos(t), za + ra * Math.sin(t)]);
  }
  for (let i = 0; i <= 10; i++) {
    const t = dir - lean + 2 * lean * i / 10;
    pts.push([xb + rb * Math.cos(t), zb + rb * Math.sin(t)]);
  }
  const at = (y) => pts.map(([x, z]) => [x, y, z]);
  return loft(at(y0), at(y1));
}

/* ---- renderer ---------------------------------------------------------- */

export class AsciiRenderer {
  /** materials: [[darkRGB, midRGB, lightRGB], ...] */
  constructor(canvas, materials) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.materials = materials;
    this.light = [0.62, -0.38, 0.68]; // key light: front, left, above
    this.fill = [0.35, 0.9, 0.26];    // weak fill, so the far side still reads
  }

  resize(width, height, fontSize) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = width * dpr;
    this.canvas.height = height * dpr;
    this.ctx.font = `600 ${fontSize * dpr}px ${FONT_FAMILY}`;
    this.cw = Math.max(1, Math.round(this.ctx.measureText("M").width));
    this.ch = Math.round(fontSize * dpr * 1.05);
    this.cols = Math.ceil(this.canvas.width / this.cw);
    this.rows = Math.ceil(this.canvas.height / this.ch);
    this.w = this.cols * 2;
    this.h = this.rows * 2;
    const n = this.w * this.h;
    this.depth = new Float32Array(n); // 1/distance, so 0 is infinitely far
    this.lum = new Float32Array(n);
    this.mat = new Uint8Array(n);
    this.part = new Uint16Array(n);
    // One code per cell, 0 for blank: what to show, and what is on screen.
    this.cells = new Uint16Array(this.cols * this.rows);
    this.shown = new Uint16Array(this.cols * this.rows);
    this.#buildAtlas(fontSize * dpr);
  }

  #buildAtlas(size) {
    this.atlas = document.createElement("canvas");
    this.atlas.width = RAMP.length * this.cw;
    this.atlas.height = this.materials.length * SHADES * this.ch;
    const g = this.atlas.getContext("2d");
    g.font = `600 ${size}px ${FONT_FAMILY}`;
    g.textBaseline = "middle";
    g.textAlign = "center";
    this.materials.forEach((stops, m) => {
      for (let s = 0; s < SHADES; s++) {
        const t = s / (SHADES - 1) * 2, i = Math.min(1, Math.floor(t));
        const rgb = stops[i].map((v, k) => Math.round(v + (stops[i + 1][k] - v) * (t - i)));
        g.fillStyle = `rgb(${rgb})`;
        for (let c = 0; c < RAMP.length; c++) {
          g.fillText(RAMP[c], (c + 0.5) * this.cw, (m * SHADES + s + 0.5) * this.ch);
        }
      }
    });
  }

  /** Orbit camera. `scale` is canvas pixels per mm at the target, which is
   *  drawn at the canvas position `centre`. */
  begin({ target, yaw, pitch, distance, scale, centre }) {
    this.depth.fill(0);
    this.part.fill(0);
    this.parts = 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const back = [cp * cy, cp * sy, sp];
    this.eye = target.map((v, i) => v + back[i] * distance);
    this.right = [-sy, cy, 0];
    this.up = [-sp * cy, -sp * sy, cp];
    this.fwd = back.map((v) => -v);
    // Focal length in samples. Cells aren't square, so x and y differ.
    this.fx = scale * distance * 2 / this.cw;
    this.fy = scale * distance * 2 / this.ch;
    this.cx = centre[0] * 2 / this.cw;
    this.cy = centre[1] * 2 / this.ch;
  }

  /** Draw a mesh. `glow` brightens it regardless of the light. */
  draw(mesh, m, material, glow = 0) {
    const id = ++this.parts;
    const { eye, right, up, fwd, light, fill } = this;
    for (const { pts, n } of mesh) {
      const nx = m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
      const ny = m[4] * n[0] + m[5] * n[1] + m[6] * n[2];
      const nz = m[8] * n[0] + m[9] * n[1] + m[10] * n[2];
      const world = (p) => [
        m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
        m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
        m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
      const p0 = world(pts[0]);
      if ((eye[0] - p0[0]) * nx + (eye[1] - p0[1]) * ny + (eye[2] - p0[2]) * nz <= 0) continue;
      const diffuse = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
      const back = Math.max(0, nx * fill[0] + ny * fill[1] + nz * fill[2]);
      const lum = Math.min(1, glow + (1 - glow) * (0.14 + 0.8 * diffuse + 0.26 * back));

      const screen = pts.map((p) => {
        const [x, y, z] = world(p);
        const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
        const inv = 1 / (dx * fwd[0] + dy * fwd[1] + dz * fwd[2]);
        return [
          this.cx + (dx * right[0] + dy * right[1]) * this.fx * inv,
          this.cy - (dx * up[0] + dy * up[1] + dz * up[2]) * this.fy * inv,
          inv];
      });
      for (let i = 2; i < screen.length; i++) {
        this.#triangle(screen[0], screen[i - 1], screen[i], lum, material, id);
      }
    }
  }

  #triangle(a, b, c, lum, material, id) {
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) return;
    const { w, h, depth } = this;
    const x0 = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5));
    const x1 = Math.min(w - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5));
    const y1 = Math.min(h - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const px = x + 0.5, py = y + 0.5;
        const v = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / area;
        const u = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const inv = a[2] + v * (b[2] - a[2]) + u * (c[2] - a[2]);
        const i = y * w + x;
        if (inv <= depth[i]) continue;
        depth[i] = inv;
        this.lum[i] = lum;
        this.mat[i] = material;
        this.part[i] = id;
      }
    }
  }

  /** Pack a glyph and its colour (an atlas position) into one number. */
  #code(glyph, material, shade) {
    return (material * SHADES + shade) * RAMP.length + glyph;
  }

  /** Bring the canvas up to date with `cells`. */
  #flush() {
    const { ctx, cells, shown, cols, cw, ch } = this;
    for (let i = 0; i < cells.length; i++) {
      const code = cells[i];
      if (code === shown[i]) continue;
      const x = i % cols * cw, y = Math.floor(i / cols) * ch;
      if (shown[i]) ctx.clearRect(x, y, cw, ch);
      if (code) {
        ctx.drawImage(this.atlas, code % RAMP.length * cw,
          Math.floor(code / RAMP.length) * ch, cw, ch, x, y, cw, ch);
      }
      shown[i] = code;
    }
  }

  /**
   * An endless floor grid. Rather than drawing polygons, each empty cell casts
   * a ray at the floor and is inked if it lands on a different tile than the
   * cell to its left or above: lines stay one character thin at any distance.
   */
  #floor({ z, tile, fade: [near, far], material }) {
    const { eye, fwd, right, up } = this;
    const above = new Array(this.cols).fill(null);
    for (let row = 0; row < this.rows; row++) {
      const sy = (this.cy - (row * 2 + 1)) / this.fy;
      const dz = fwd[2] + up[2] * sy;
      const t = (z - eye[2]) / dz; // distance along the view axis
      if (dz >= 0 || t > far) continue;
      const shade = Math.min(SHADES - 1, Math.floor((far - t) / (far - near) * SHADES));
      let left = null;
      for (let col = 0; col < this.cols; col++) {
        const sx = (col * 2 + 1 - this.cx) / this.fx;
        const i = Math.floor((eye[0] + t * (fwd[0] + right[0] * sx + up[0] * sy)) / tile);
        const j = Math.floor((eye[1] + t * (fwd[1] + right[1] * sx + up[1] * sy)) / tile);
        const key = i * 4096 + j;
        const s = (row * this.w + col) * 2;
        const empty = !(this.depth[s] || this.depth[s + 1]
          || this.depth[s + this.w] || this.depth[s + this.w + 1]);
        if (empty && ((left !== null && key !== left) || (above[col] !== null && key !== above[col]))) {
          this.cells[row * this.cols + col] = this.#code(3, material, shade);
        }
        left = above[col] = key;
      }
    }
  }

  /** Resolve samples to characters. `hide(material, col, row)` drops cells. */
  end({ hide, floor }) {
    const { w, depth, lum, mat, part } = this;
    this.cells.fill(0);
    if (floor) this.#floor(floor);
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        const i = row * 2 * w + col * 2;
        let sum = 0, near = -1, best = 0;
        for (const j of [i, i + 1, i + w, i + w + 1]) {
          if (!depth[j]) continue;
          sum += lum[j];
          if (depth[j] > best) { best = depth[j]; near = j; }
        }
        if (near < 0 || (hide && hide(mat[near], col, row))) continue;
        let level = sum / 4;
        // Ink the outline: a cell just behind another part's edge goes dark.
        for (const j of [near - 2, near + 2, near - 2 * w, near + 2 * w]) {
          if (part[j] && part[j] !== part[near] && mat[j] === mat[near]
              && depth[j] > best * 1.004) { level *= 0.35; break; }
        }
        const glyph = Math.max(1, Math.min(RAMP.length - 1, Math.round(level * (RAMP.length - 1))));
        const shade = Math.min(SHADES - 1, Math.floor(level * SHADES));
        this.cells[row * this.cols + col] = this.#code(glyph, mat[near], shade);
      }
    }
    this.#flush();
  }
}
