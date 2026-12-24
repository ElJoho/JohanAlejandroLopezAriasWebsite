// The light/dark button: in the header or, on a phone, in the footer.
//
// Pages are dark unless the visitor picks light. A line in base.html's <head>
// applies the saved choice before the first paint; this module changes it.

const root = document.documentElement;
const buttons = document.querySelectorAll(".theme-toggle");

function show(theme) {
  root.dataset.theme = theme;
  // Only in the header: the one in the footer changes its text
  buttons[0].setAttribute("aria-pressed", String(theme === "light"));
}

show(root.dataset.theme);

function toggle() {
  const theme = root.dataset.theme === "light" ? "dark" : "light";
  show(theme);
  try {
    localStorage.setItem("theme", theme);
  } catch {
    // Storage is blocked: the choice lasts until the next page
  }
}

for (const button of buttons) button.addEventListener("click", toggle);

// Chosen in another tab
addEventListener("storage", (event) => {
  if (event.key === "theme") show(event.newValue ?? "dark");
});

// Back and Forward can bring a page back as it was before the choice
addEventListener("pageshow", (event) => {
  if (event.persisted) show(localStorage.getItem("theme") ?? "dark");
});
