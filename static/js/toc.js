// Progressive enhancement for the table of contents that build.py generates.
//
// Without JS it already opens, closes and links to every section, because it
// is a plain <details>. This module marks the section being read, and closes
// the panel when it is covering the text.

const toc = document.querySelector(".toc");
const list = toc.querySelector("ol");
const links = [...toc.querySelectorAll("a")];
const headings = links.map((link) => document.getElementById(link.hash.slice(1)));

// From this width the open panel fits in the margin (see .toc in styles.css)
const fitsInMargin = matchMedia("(min-width: 84.5rem)");

let current = null;

// Bring the current section to the middle of the list. Offsets ignore CSS
// transforms, so this also works while the panel is still swinging in, when
// scrollIntoView() would measure it turned on its side.
function revealCurrent() {
  if (!toc.open || !current) return;
  list.scrollTop = current.offsetTop - list.offsetTop - list.clientHeight / 2;
}

function markCurrent() {
  // The last heading above the upper third of the window; at the very end of
  // the page, the last one, which may be too low to ever get there.
  const line = innerHeight / 3;
  const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const index = atEnd
    ? headings.length - 1
    : headings.findLastIndex((heading) => heading.getBoundingClientRect().top <= line);
  if (links[index] === current) return;

  current?.removeAttribute("aria-current");
  current = links[index];
  current?.setAttribute("aria-current", "true");
  revealCurrent();
}

function close() {
  toc.open = false;
}

addEventListener("scroll", markCurrent, { passive: true });
addEventListener("resize", markCurrent);
markCurrent();

toc.addEventListener("toggle", revealCurrent);

document.addEventListener("click", (event) => {
  const choseSection = event.target.closest(".toc a");
  const outside = !toc.contains(event.target);
  if (!fitsInMargin.matches && (choseSection || outside)) close();
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !toc.open) return;
  close();
  toc.querySelector("summary").focus();
});
