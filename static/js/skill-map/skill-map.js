// <skill-map>: areas of work and the tools used in them, as a graph that floats,
// makes way for the cursor and can be dragged. Selecting a node lights up what it
// is connected to and explains it in a card.
//
// Every node is held at its place by a spring, and pulls a little on its neighbours.
// With reduced motion the map stands still, but it can be explored all the same.

import { AREAS, SIZES, TOOLS, TOUR } from "./layout.js";

const SVG = "http://www.w3.org/2000/svg";
const CENTRE = "translate(-100 -92)"; // of the drawings
const CURSOR_REACH = 95;
const TOUR_START = 5; // seconds
const TOUR_STEP = 4;

function draw(tag, attributes, parent) {
  const element = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return parent.appendChild(element);
}

class SkillMap extends HTMLElement {
  narrow = matchMedia("(max-width: 63.99rem)");
  still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  selected = null;
  locked = false; // a click keeps the selection while the cursor moves on
  touched = false; // the visitor has taken over from the tour
  cursor = null;
  drag = null;

  connectedCallback() {
    if (this.svg) return;
    this.drawBackdrop();
    this.svg = draw("svg", {
      class: "skill-map__graph", role: "group", "aria-label": this.getAttribute("aria-label"),
    }, this);
    this.removeAttribute("aria-label");
    this.createNodes();
    this.createCard();
    this.listen();
    this.layOut();
    this.narrow.addEventListener("change", () => this.layOut());
    if (!this.still) this.animate();
  }

  // --- Drawing ---------------------------------------------------------

  createNodes() {
    const texts = this.querySelector("template").content;
    this.nodes = Object.entries({ ...AREAS, ...TOOLS }).map(([id, data], index) => {
      const source = texts.querySelector(`[data-id="${id}"]`);
      return {
        ...data, id, index, links: [], vx: 0, vy: 0,
        name: source.textContent, text: source.dataset.text, href: source.getAttribute("href"),
      };
    });
    this.byId = Object.fromEntries(this.nodes.map((node) => [node.id, node]));

    // Lines first, so that the nodes cover their ends
    this.links = this.nodes.flatMap((tool) => (tool.areas ?? []).map((id) => {
      const link = { ends: [this.byId[id], tool], line: draw("line", {}, this.svg) };
      for (const node of link.ends) node.links.push(link);
      return link;
    }));
    for (const link of this.links) link.pulse = draw("circle", { class: "pulse", r: 3.2 }, this.svg);

    for (const node of this.nodes) {
      node.group = draw("g", {
        class: node.art ? "node area" : "node", role: "button", tabindex: 0, "aria-label": node.name,
      }, this.svg);
      draw("circle", { r: 22, fill: "transparent" }, node.group); // easier to hit
      if (node.art) {
        node.disc = draw("circle", { class: "disc" }, node.group);
        node.drawing = draw("g", { class: "art" }, node.group);
        node.drawing.innerHTML = node.art;
      } else {
        draw("circle", { class: "dot", r: node.links.length > 1 ? 7 : 5 }, node.group);
      }
      node.label = draw("text", { y: -12 }, node.group);
      node.label.textContent = node.name;
    }
  }

  createCard() {
    this.card = document.createElement("div");
    this.card.className = "skill-map__card";
    const { title, hover, tap } = this.dataset;
    const canDrag = matchMedia("(hover: hover)").matches && !this.still;
    this.fillCard(title, canDrag ? hover : tap);
    this.append(this.card);
  }

  fillCard(title, text, link) {
    const heading = document.createElement("strong");
    const paragraph = document.createElement("p");
    heading.textContent = title;
    paragraph.append(text);
    if (link) paragraph.append(" ", link);
    this.card.replaceChildren(heading, paragraph);
  }

  /* A faint net behind the whole cover: scattered points, each joined to the two
     nearest. The numbers are only random-looking, so it is the same on every visit. */
  drawBackdrop() {
    const backdrop = draw("svg", {
      class: "skill-map__backdrop", viewBox: "0 0 1600 900",
      preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true",
    }, this);
    this.parentElement.prepend(backdrop);

    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
    const points = [];
    while (points.length < 90) {
      const point = { x: random() * 1600, y: random() * 900 };
      if (points.every((other) => distance(point, other) > 95)) points.push(point);
    }
    for (const p of points) {
      const nearest = points.toSorted((a, b) => distance(p, a) - distance(p, b)).slice(1, 3);
      for (const q of nearest) draw("line", { x1: p.x, y1: p.y, x2: q.x, y2: q.y }, backdrop);
      draw("circle", { cx: p.x, cy: p.y, r: 2.6 }, backdrop);
    }
  }

  /* Send every node to its place in the wide or the narrow map */
  layOut() {
    const narrow = this.narrow.matches;
    const [width, height] = SIZES[Number(narrow)];
    const radius = narrow ? 25 : 37;
    this.svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    for (const node of this.nodes) {
      [node.homeX, node.homeY] = node.at[Number(narrow)];
      if (this.still) [node.x, node.y] = [node.homeX, node.homeY];
      else if (node.x === undefined) [node.x, node.y] = [width / 2, height / 2];
      if (node.art) {
        node.disc.setAttribute("r", radius);
        node.drawing.setAttribute("transform", `scale(${radius * 0.0071}) ${CENTRE}`);
        node.label.setAttribute("y", radius + (narrow ? 17 : 19));
      }
    }
    if (this.still) this.render();
  }

  // --- Interaction -----------------------------------------------------

  listen() {
    for (const node of this.nodes) {
      const { group } = node;
      group.addEventListener("pointerenter", (event) => {
        if (event.pointerType !== "touch" && !this.drag && !this.locked) this.select(node);
      });
      group.addEventListener("focus", () => {
        if (group.matches(":focus-visible")) this.select(node);
      });
      group.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        this.toggle(node);
      });
      group.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "touch") return; // a finger scrolls the page
        event.preventDefault();
        this.drag = { node, distance: 0 };
        this.svg.setPointerCapture(event.pointerId);
      });
    }

    this.svg.addEventListener("pointermove", (event) => {
      if (event.pointerType === "touch") return;
      this.cursor = new DOMPoint(event.clientX, event.clientY)
        .matrixTransform(this.svg.getScreenCTM().inverse());
      if (!this.drag) return;
      this.drag.distance += Math.abs(event.movementX) + Math.abs(event.movementY);
      if (this.wasDragged() && this.selected !== this.drag.node) this.select(this.drag.node);
    });
    this.svg.addEventListener("pointerleave", () => { this.cursor = null; });

    // The click arrives after the pointer is released, and on the svg itself if
    // the pointer was captured, so the drag says which node it was about
    this.svg.addEventListener("pointercancel", () => { this.drag = null; });
    this.svg.addEventListener("pointerup", () => {
      if (!this.drag) return;
      const { node } = this.drag;
      if (!this.wasDragged()) this.toggle(node);
      this.drag = null;
      this.released = true;
      setTimeout(() => { this.released = false; }, 50);
    });
    this.svg.addEventListener("click", (event) => {
      if (this.released) return;
      const node = this.nodes.find(({ group }) => group.contains(event.target));
      if (node) this.toggle(node);
      else this.locked = false;
    });
  }

  wasDragged() {
    return this.drag.distance > 4;
  }

  toggle(node) {
    this.locked = !(this.locked && this.selected === node);
    this.select(node);
  }

  select(node, byVisitor = true) {
    this.touched ||= byVisitor;
    this.selected = node;
    this.svg.classList.add("is-active");
    for (const element of this.svg.querySelectorAll(".lit, .selected")) {
      element.classList.remove("lit", "selected");
    }
    node.group.classList.add("lit", "selected");
    for (const { line, ends } of node.links) {
      line.classList.add("lit");
      for (const end of ends) end.group.classList.add("lit");
    }

    const { area, areas, work, where } = this.dataset;
    const names = node.links.map(({ ends }) => ends[0].name);
    const text = node.text ?? `${names.length > 1 ? areas : area}: ${names.join(" · ")}.`;
    let link;
    if (node.href) {
      link = document.createElement("a");
      link.href = node.href;
      link.textContent = node.text ? work : where;
    }
    this.card.setAttribute("aria-live", byVisitor ? "polite" : "off");
    this.fillCard(node.name, text, link);
  }

  // --- Movement --------------------------------------------------------

  animate() {
    let time = 0;
    let last = performance.now();
    let stop = 0;
    let visible = true;
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; }).observe(this.svg);

    const frame = (now) => {
      requestAnimationFrame(frame);
      const elapsed = Math.min(0.033, (now - last) / 1000);
      last = now;
      if (!visible) return;
      time += elapsed;
      this.move(time, elapsed / 2); // in two steps, which keeps the springs stable
      this.move(time, elapsed / 2);
      this.render(time);
      if (!this.touched && stop < TOUR.length && time > TOUR_START + stop * TOUR_STEP) {
        this.select(this.byId[TOUR[stop++]], false);
      }
    };
    requestAnimationFrame(frame);
  }

  move(time, dt) {
    for (const node of this.nodes) {
      const { index } = node;
      if (time < index * 0.03) continue; // they set off one after the other
      if (this.drag?.node === node && this.cursor) {
        Object.assign(node, { x: this.cursor.x, y: this.cursor.y, vx: 0, vy: 0 });
        continue;
      }
      // Home, which sways a little
      let fx = (node.homeX + 3.5 * Math.sin(time * 0.6 + index * 1.7) - node.x) * 26;
      let fy = (node.homeY + 3.5 * Math.cos(time * 0.5 + index * 2.3) - node.y) * 26;
      // The neighbours, most of all one that is being dragged
      for (const { ends } of node.links) {
        const other = ends[0] === node ? ends[1] : ends[0];
        const pull = this.drag?.node === other ? 22 : 3;
        fx += (other.x - other.homeX - node.x + node.homeX) * pull;
        fy += (other.y - other.homeY - node.y + node.homeY) * pull;
      }
      // The cursor pushes away
      if (this.cursor && !this.drag && node !== this.selected) {
        const dx = node.x - this.cursor.x;
        const dy = node.y - this.cursor.y;
        const distance = Math.hypot(dx, dy) || 1;
        const push = Math.max(0, 1 - distance / CURSOR_REACH) * 520;
        fx += (dx / distance) * push;
        fy += (dy / distance) * push;
      }
      const friction = Math.exp(-5.5 * dt);
      node.vx = (node.vx + fx * dt) * friction;
      node.vy = (node.vy + fy * dt) * friction;
      node.x += node.vx * dt;
      node.y += node.vy * dt;
    }
  }

  render(time = 0) {
    for (const { group, x, y } of this.nodes) {
      group.setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    }
    this.links.forEach(({ ends: [a, b], line, pulse }, index) => {
      line.setAttribute("x1", a.x);
      line.setAttribute("y1", a.y);
      line.setAttribute("x2", b.x);
      line.setAttribute("y2", b.y);

      // Now and then a pulse runs along each line; from the selected node, all the time
      const active = this.selected === a || this.selected === b;
      const [from, to] = this.selected === b ? [b, a] : [a, b];
      const progress = active ? (time * 0.75 + index * 0.13) % 1 : (time * 0.22 + index * 0.377) % 2.6;
      const running = time > 2 && progress < 1;
      const strength = active ? 1 : this.selected ? 0.12 : 0.75;
      pulse.style.opacity = running ? strength * Math.min(1, 6 * progress, 6 * (1 - progress)) : 0;
      if (!running) return;
      pulse.setAttribute("cx", from.x + (to.x - from.x) * progress);
      pulse.setAttribute("cy", from.y + (to.y - from.y) * progress);
    });
  }
}

customElements.define("skill-map", SkillMap);
