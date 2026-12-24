/* Client-side half of the site's own search engine. Two components share
 * this module:
 *
 *   <site-search>  — the bar in the header and the window it opens, on a
 *                    click or Ctrl+K: BM25 results while typing, tag
 *                    browser when the field is empty.
 *   <search-page>  — the /search/ page: full result list plus tag filter
 *                    toggles (AND/OR), state mirrored into the URL so
 *                    searches are shareable.
 *
 * build.py emits one index per language — /search-index.<lang>.json,
 * holding that language's genuine translations only — with an inverted
 * index (term -> {docId: freq}), doc metadata, token counts, the language
 * tree's URL root, and the localized UI strings, so this module contains
 * no user-facing text of its own. The page's <html lang> picks the file;
 * it is fetched once, lazily — when the header's window first opens, on
 * connect for the search page.
 *
 * tokenize() MUST stay in step with tokenize() in build.py: same lowercase,
 * accent-strip, split, and singularize rules. The one deliberate difference
 * is stop-words: the build strips them, so a stop-word query term is simply
 * absent from the index and scores nothing — no client-side list needed.
 */

const K1 = 1.5; // BM25 term-frequency saturation
const B = 0.75; // BM25 length normalization
const MAX_WINDOW_RESULTS = 8;

// Macs use ⌘ where others use Ctrl
const IS_MAC = navigator.platform.startsWith("Mac");

let indexPromise;

/** One shared fetch of the current language's index; the header's window
 * and the search page reuse it. */
function loadIndex() {
  const lang = document.documentElement.lang || "en";
  indexPromise ??= fetch(`/search-index.${lang}.json`)
    .then((res) => {
      if (!res.ok) throw new Error(res.status);
      return res.json();
    })
    .then((data) => {
      data.avgLen =
        data.docs.reduce((sum, d) => sum + d.len, 0) / (data.docs.length || 1);
      return data;
    });
  return indexPromise;
}

function tokenize(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // strip combining accents, matching build.py
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((t) =>
      t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t
    );
}

function escapeHtml(text) {
  return text.replace(/[&<>"]/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])
  );
}

/** BM25 over the query terms; returns all matching docs, best first. */
function bm25(data, query) {
  const { docs, index } = data;
  const scores = new Map();
  for (const term of new Set(tokenize(query))) {
    const postings = index[term];
    if (!postings) continue;
    const df = Object.keys(postings).length;
    const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
    for (const [id, tf] of Object.entries(postings)) {
      const norm = 1 - B + (B * docs[id].len) / data.avgLen;
      const score = (idf * tf * (K1 + 1)) / (tf + K1 * norm);
      scores.set(id, (scores.get(id) ?? 0) + score);
    }
  }
  return [...scores.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => docs[id]);
}

function resultItem(data, d) {
  const section = data.strings.sections[d.section] ?? d.section;
  return `
      <li>
        <a href="${d.url}">${escapeHtml(d.title)}</a>
        <span class="search-result-meta">${escapeHtml(section)}</span>
        <p>${escapeHtml(d.excerpt)}</p>
      </li>`;
}

/* ------------------------------------------------------------------ */
/* <site-search> — the header's bar and the window it turns into       */
/* ------------------------------------------------------------------ */

class SiteSearch extends HTMLElement {
  connectedCallback() {
    this.bar = this.querySelector(".search-bar");
    this.dialog = this.querySelector("dialog");
    this.input = this.querySelector("input");
    this.results = this.querySelector(".search-results");
    this.more = this.querySelector(".search-more");

    // The bar arrives from the build as a link to the search page (the
    // no-JS fallback); upgrade it to open the window.
    this.bar.setAttribute("aria-haspopup", "dialog");
    if (IS_MAC) this.bar.querySelector("kbd").textContent = "⌘ K";
    this.bar.addEventListener("click", (e) => {
      e.preventDefault();
      this.open();
    });
    document.addEventListener("keydown", (e) => {
      if (!(IS_MAC ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "k") return;
      e.preventDefault(); // or the browser goes to its own search box
      this.open();
    });

    this.input.addEventListener("input", () => this.update());
    this.dialog.addEventListener("keydown", (e) => this.onKeydown(e));
    this.querySelector(".search-close").addEventListener("click", () =>
      this.dialog.close()
    );

    // A click beside the window reaches the dialog itself, not something in
    // it. The press has to be there too: selecting the text in the field can
    // end outside, and that is no reason to close.
    let pressed;
    this.dialog.addEventListener("pointerdown", (e) => (pressed = e.target));
    this.dialog.addEventListener("click", (e) => {
      if (e.target === this.dialog && pressed === this.dialog) this.dialog.close();
    });
  }

  /** Opens at once; the first time, the list follows when the index is here. */
  async open() {
    if (this.dialog.open) return;
    this.input.value = "";
    this.update();
    const page = document.documentElement;
    page.style.setProperty("--scrollbar", `${innerWidth - page.clientWidth}px`);
    this.dialog.showModal();
    this.jump();
    if (this.data) return;
    try {
      this.data = await loadIndex();
    } catch {
      // Localized via the build, as on the search page
      this.results.innerHTML = `<li class="search-empty">${escapeHtml(this.dataset.unavailable)}</li>`;
      return;
    }
    this.update(); // catch up if the user typed while the index loaded
  }

  /** The window starts out as the bar: in its place, at its size, showing
   * only what fits in it. From there it grows to its own place and size.
   * What shows first is the start of the field; if the bar is just the
   * magnifying glass, the close button, which ends up about where that was. */
  jump() {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const bar = this.bar.getBoundingClientRect();
    const box = this.dialog.getBoundingClientRect();
    const field = this.input.form.getBoundingClientRect();
    const scale = Math.max(bar.width / box.width, bar.height / field.height);
    const hidden = box.width - bar.width / scale;
    const left = bar.width < 2 * bar.height ? hidden : 0; // is it the glass?
    const right = hidden - left;
    const bottom = box.height - bar.height / scale;
    const x = bar.x - left * scale - box.x;
    const y = Math.max(bar.y, -bar.height) - box.y; // the bar may be scrolled away
    this.dialog.animate(
      {
        transform: [`translate(${x}px, ${y}px) scale(${scale})`, "none"],
        clipPath: [
          `inset(0 ${right}px ${bottom}px ${left}px round 0.25rem)`,
          "inset(-7rem round 0.75rem)", // room for the shadow
        ],
      },
      { duration: 320, easing: "cubic-bezier(0.2, 0.7, 0.2, 1)" }
    );
  }

  update() {
    if (!this.data) return;
    const { strings: s } = this.data;
    const query = this.input.value.trim();
    const hits = bm25(this.data, query).slice(0, MAX_WINDOW_RESULTS);
    let more;
    if (!query) {
      // Show the tag vocabulary so visitors who don't know what to type can
      // browse instead. Chips are plain links to the build-time tag pages.
      this.renderBrowse();
      more = s.filter_tags;
    } else if (hits.length) {
      this.results.innerHTML = hits.map((d) => resultItem(this.data, d)).join("");
      more = s.all_results;
    } else {
      this.results.innerHTML = `<li class="search-empty">${escapeHtml(s.no_results)}</li>`;
      more = s.browse_everything;
    }
    this.results.scrollTop = 0;

    // The line at the bottom leads to the search page, which has more options.
    // If there are results, it takes the query along.
    this.more.textContent = more;
    this.more.search = hits.length ? new URLSearchParams({ q: query }) : "";
  }

  renderBrowse() {
    const { tags, root, strings: s } = this.data;
    const group = (label, list, urlFor) =>
      list.length
        ? `
      <li class="search-browse">
        <span class="search-browse-label">${escapeHtml(label)}</span>
        <ul class="search-tag-group">
          ${list
            .map((t) => `<li><a class="tag" href="${urlFor(t)}">${t}</a></li>`)
            .join("")}
        </ul>
      </li>`
        : "";
    this.results.innerHTML =
      group(s.browse_discipline, tags.discipline, (t) => `${root}discipline/${t}/`) +
      group(s.browse_tech, tags.tech, (t) => `${root}tags/${t}/`);
  }

  onKeydown(event) {
    if (event.key === "Escape") {
      event.preventDefault(); // or Chrome only empties the field
      this.dialog.close();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();

    const links = [...this.dialog.querySelectorAll("a")];
    const pos = links.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      (links[pos + 1] ?? links[0]).focus();
    } else if (pos > 0) {
      links[pos - 1].focus();
    } else {
      this.input.focus();
    }
  }
}

/* ------------------------------------------------------------------ */
/* <search-page> — the /search/ page                                   */
/* ------------------------------------------------------------------ */

class SearchPage extends HTMLElement {
  async connectedCallback() {
    this.input = this.querySelector('input[type="search"]');
    this.chips = [...this.querySelectorAll("a.tag[data-tag]")];
    this.count = this.querySelector(".search-count");
    this.results = this.querySelector(".search-results");
    this.modeRadios = [...this.querySelectorAll('input[name="tag-mode"]')];

    // The chips arrive from the build as links to the tag pages (the
    // no-JS fallback); upgrade them to filter toggles.
    for (const chip of this.chips) {
      chip.setAttribute("role", "button");
      chip.setAttribute("aria-pressed", "false");
      chip.addEventListener("click", (e) => {
        e.preventDefault();
        this.toggleChip(chip);
      });
    }
    this.input.addEventListener("input", () => this.update());
    for (const radio of this.modeRadios) {
      radio.addEventListener("change", () => this.update());
    }

    try {
      this.data = await loadIndex();
    } catch {
      // Localized via the build (the index that would carry the strings
      // is exactly what failed to load).
      this.count.textContent = this.dataset.unavailable ?? "Search is unavailable.";
      return;
    }
    this.applyUrlParams();
    this.update();
  }

  toggleChip(chip) {
    const on = chip.classList.toggle("tag--active");
    chip.setAttribute("aria-pressed", String(on));
    this.update();
  }

  /** Restore state from a shared /search/?q=…&tags=…&mode=and URL. */
  applyUrlParams() {
    const params = new URLSearchParams(location.search);
    this.input.value = params.get("q") ?? "";
    const active = new Set((params.get("tags") ?? "").split(",").filter(Boolean));
    for (const chip of this.chips) {
      if (active.has(chip.dataset.tag)) {
        chip.classList.add("tag--active");
        chip.setAttribute("aria-pressed", "true");
      }
    }
    if (params.get("mode") === "and") {
      this.modeRadios.find((r) => r.value === "and").checked = true;
    }
  }

  update() {
    const query = this.input.value.trim();
    const active = this.chips
      .filter((c) => c.classList.contains("tag--active"))
      .map((c) => c.dataset.tag);
    const mode = this.modeRadios.find((r) => r.checked)?.value ?? "or";

    // Text matches ranked by BM25; with no query, everything newest-first.
    let hits = query
      ? bm25(this.data, query)
      : [...this.data.docs].sort((a, b) => (a.date < b.date ? 1 : -1));
    if (active.length) {
      hits = hits.filter((d) =>
        mode === "and"
          ? active.every((t) => d.tags.includes(t))
          : active.some((t) => d.tags.includes(t))
      );
    }

    const s = this.data.strings;
    this.count.textContent =
      hits.length === 1 ? s.results_one : s.results_many.replace("{n}", hits.length);
    this.results.innerHTML = hits.map((d) => resultItem(this.data, d)).join("");

    // Mirror the state into the URL so searches are shareable.
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (active.length) params.set("tags", active.join(","));
    if (mode === "and") params.set("mode", "and");
    const qs = params.toString();
    history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
  }
}

customElements.define("site-search", SiteSearch);
customElements.define("search-page", SearchPage);
