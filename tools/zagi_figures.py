#!/usr/bin/env python3
"""Charts for the flying-wing write-ups, as SVG, one file per language.

Reads the analysis results of the BerkirkRe-Design repository and writes into
the content bundles. Needs numpy and matplotlib; not part of the site build.

    python3 tools/zagi_figures.py ~/drones/Xwings/BerkirkRe-Design
"""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

SRC = Path(sys.argv[1]).expanduser()
CONTENT = Path(__file__).resolve().parent.parent / "content"
CAD_ARTICLE = CONTENT / "articles" / "flying-wing-nine-cad-models" / "img"
AERO_ARTICLE = CONTENT / "articles" / "flying-wing-choosing-a-design" / "img"

INK, INK2, GRID, GREY, PALE = "#26282a", "#5a5e62", "#e3e3e3", "#a3a7ab", "#d3d5d7"
ORANGE, BLUE = "#e64a19", "#2a78d6"
plt.rcParams.update({
    "figure.facecolor": "white", "axes.facecolor": "white", "font.size": 11,
    "text.color": INK, "axes.labelcolor": INK2, "xtick.color": INK2, "ytick.color": INK,
    "axes.edgecolor": GRID, "axes.spines.top": False, "axes.spines.right": False,
    "axes.spines.left": False, "axes.axisbelow": True, "svg.hashsalt": "zagi",
    "xtick.major.size": 0, "ytick.major.size": 0,
})

B = "berkirkSiloute"
CC, RT, CW = "ConstantCorners", "ReducedTail", "ChangedWings"
VARIANTS = [B, B + CW, B + RT, B + RT + CW, B + CC, B + CC + CW, B + CC + RT, B + CC + RT + CW, "contourn"]
SHORT = ["Base", "CW", "RT", "RT+CW", "CC", "CC+CW", "CC+RT", "CC+RT+CW", "Contour"]
PICK = 7

inviscid = json.loads((SRC / "analysis/avl/results.json").read_text())["models"]
viscous = json.loads((SRC / "analysis/avl/results_visc.json").read_text())["models"]
drag = json.loads((SRC / "analysis/avl/drag.json").read_text())["models"]

T = {
    "en": dict(
        thin="Base", thick="Constant corners (CC)", mm="mm",
        section="Section 550 mm from the centre, true proportions",
        trim_x="Elevon angle at 12 m/s (°, negative = up)",
        visc="with viscous correction", inv="without",
        drag_x="Drag coefficient at 12 m/s, trimmed",
        wing="wing profile", induced="induced", tail="tail face", winglet="winglets",
        battery="battery", esc="ESC", fc="autopilot", servos="2 servos", rest="other electronics",
        left="left for motor, propeller\nand the whole airframe", goal="700 g", grams="Mass (g)",
        np_="neutral point", cg="plan CG", elevon="elevon", behind="mm behind the nose", span="mm from the centreline"),
    "es": dict(
        thin="Base", thick="Bordes constantes (CC)", mm="mm",
        section="Sección a 550 mm del centro, proporciones reales",
        trim_x="Ángulo del elevón a 12 m/s (°, negativo = arriba)",
        visc="con corrección viscosa", inv="sin ella",
        drag_x="Coeficiente de arrastre a 12 m/s, trimado",
        wing="perfil del ala", induced="inducido", tail="cara trasera", winglet="winglets",
        battery="batería", esc="ESC", fc="autopiloto", servos="2 servos", rest="otra electrónica",
        left="libre para motor,\nhélice y estructura", goal="700 g", grams="Masa (g)",
        np_="punto neutro", cg="CG del plano", elevon="elevón", behind="mm detrás de la nariz", span="mm desde el centro"),
}


def save(fig, folder, name, lang):
    folder.mkdir(parents=True, exist_ok=True)
    fig.savefig(folder / f"{name}.{lang}.svg", metadata={"Date": None})
    plt.close(fig)


def num(value, digits, lang):
    text = f"{value:.{digits}f}".replace("-", "−")
    return text.replace(".", ",") if lang == "es" else text


def section_loop(model, y):
    """Cut the fine STL (X aft, Y span, Z up) with the plane Y = y."""
    raw = np.fromfile(SRC / f"STL/cfd/{model}.stl", offset=84,
                      dtype=np.dtype([("n", "<3f4"), ("v", "<9f4"), ("a", "<u2")]))
    tri = raw["v"].reshape(-1, 3, 3).astype(float)
    side = tri[:, :, 1] > y
    tri, side = tri[side.any(1) & ~side.all(1)], side[side.any(1) & ~side.all(1)]
    segments = []
    for t, s in zip(tri, side):
        cut = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            if s[a] != s[b]:
                p = t[a] + (y - t[a][1]) / (t[b][1] - t[a][1]) * (t[b] - t[a])
                cut.append((p[0], p[2]))
        segments.append(cut)
    # Chain the loose segments into one closed outline.
    rest = [[tuple(np.round(p, 3)) for p in seg] for seg in segments]
    loop = list(rest.pop())
    while rest:
        i, end = min(((i, e) for i in range(len(rest)) for e in (0, 1)),
                     key=lambda ie: np.hypot(*np.subtract(rest[ie[0]][ie[1]], loop[-1])))
        loop.append(rest.pop(i)[1 - end])
    return np.array(loop)


def fig_section(lang, t):
    fig, axes = plt.subplots(2, 1, figsize=(5, 2.5), sharex=True)
    fig.subplots_adjust(left=0.02, right=0.98, top=0.88, bottom=0.04, hspace=0.35)
    fig.text(0.02, 0.94, t["section"], color=INK2, fontsize=10.5)
    for ax, model, name, color in ((axes[0], B, t["thin"], INK), (axes[1], B + CC, t["thick"], ORANGE)):
        loop = SECTIONS[model] - SECTIONS[model].min(axis=0)
        ax.plot(*loop.T, color=color, lw=1.8, solid_joinstyle="round")
        ax.set_aspect("equal")
        ax.set_ylim(-3, 24)
        ax.axis("off")
        ax.text(0, 21, name, fontweight="bold", va="bottom")
    save(fig, CAD_ARTICLE, "edges", lang)


def rows(ax):
    y = np.arange(len(VARIANTS))[::-1]
    ax.set_yticks(y, SHORT)
    ax.get_yticklabels()[PICK].set_fontweight("bold")
    ax.set_ylim(-0.6, len(VARIANTS) - 0.4)
    return y


def trim(models, model):
    entry = models[model]["trim"]
    row = next(r for r in entry if r["V"] == 12.0) if isinstance(entry, list) else entry["12.0"]
    return next(row[k] for k in ("elev", "de", "delta", "elevon") if k in row)


def fig_trim(lang, t):
    fig, ax = plt.subplots(figsize=(5, 4.4))
    fig.subplots_adjust(left=0.21, right=0.97, top=0.9, bottom=0.13)
    y = rows(ax)
    v = [trim(viscous, m) for m in VARIANTS]
    i = [trim(inviscid, m) for m in VARIANTS]
    ax.hlines(y, i, v, color=PALE, lw=2.5)
    ax.plot(v, y, "o", color=ORANGE, ms=8, label=t["visc"])
    ax.plot(i, y, "o", color=GREY, ms=8, label=t["inv"])
    for yy, a in zip(y, v):
        ax.text(a + 0.4, yy, num(a, 1, lang), va="center", fontsize=10)
    ax.axvline(0, color=INK, lw=1)
    ax.set_xlim(-13.5, 0.4)
    ax.set_xticks([-12, -9, -6, -3, 0], ["−12", "−9", "−6", "−3", "0"])
    ax.grid(axis="x", color=GRID, lw=0.8)
    ax.set_xlabel(t["trim_x"])
    ax.legend(frameon=False, ncols=2, loc="lower left", bbox_to_anchor=(-0.02, 1.0), handletextpad=0.2)
    save(fig, AERO_ARTICLE, "trim", lang)


def fig_drag(lang, t):
    fig, ax = plt.subplots(figsize=(5, 4.4))
    fig.subplots_adjust(left=0.21, right=0.97, top=0.86, bottom=0.13)
    y = rows(ax)
    at12 = [next(r for r in drag[m]["rows"] if r["V"] == 12.0) for m in VARIANTS]
    left = np.zeros(len(VARIANTS))
    for key, name, color in (("CDbase", t["tail"], ORANGE), ("CDp", t["wing"], GREY),
                             ("CDi", t["induced"], PALE), ("CDwl", t["winglet"], INK2)):
        values = np.array([r[key] for r in at12])
        ax.barh(y, values, left=left, height=0.62, color=color, edgecolor="white", linewidth=1.5, label=name)
        left += values
    for yy, r in zip(y, at12):
        ax.text(r["CD"] + 0.0003, yy, num(r["CD"], 4, lang), va="center", fontsize=10)
    ax.set_xlim(0, 0.0245)
    ax.set_xticks([0, 0.005, 0.01, 0.015, 0.02], [num(x, 3, lang) if x else "0" for x in (0, .005, .01, .015, .02)])
    ax.grid(axis="x", color=GRID, lw=0.8)
    ax.set_xlabel(t["drag_x"])
    ax.legend(frameon=False, ncols=2, loc="lower left", bbox_to_anchor=(-0.02, 1.0),
              handletextpad=0.4, columnspacing=1.0, handlelength=1, fontsize=10)
    save(fig, AERO_ARTICLE, "drag", lang)


def fig_mass(lang, t):
    # weights/components.md. "Other": camera 12, power lead 18, USB 4, LED 5,
    # safety switch 10, PPM encoder 2, receiver 3.5 and transmitter 14 (it reads 11 or 17).
    parts = [(t["battery"], 367, ORANGE), (t["esc"], 56, GREY), (t["fc"], 40, GREY),
             (t["servos"], 28, GREY), (t["rest"], 68.5, GREY)]
    fig, ax = plt.subplots(figsize=(5, 3.2))
    fig.subplots_adjust(left=0.36, right=0.95, top=0.9, bottom=0.18)
    x, y = 0, len(parts)
    for name, mass, color in parts:
        ax.barh(y, mass, left=x, height=0.62, color=color)
        ax.text(x + mass + 8, y, f"{mass:.0f}" if mass != 68.5 else "≈ 69", va="center", fontsize=10)
        ax.text(-15, y, name, ha="right", va="center")
        x += mass
        y -= 1
    ax.barh(0, 700 - x, left=x, height=0.62, facecolor="white", edgecolor=ORANGE, lw=1.5, ls=(0, (3, 2)))
    ax.text(-15, 0, t["left"], ha="right", va="center", fontsize=9.5, linespacing=1.1)
    ax.text(x - 8, 0, f"≈ {700 - x:.0f}", ha="right", va="center", fontsize=10, fontweight="bold")
    ax.axvline(700, color=INK, lw=1)
    ax.text(700, len(parts) + 0.55, t["goal"], ha="center", va="bottom", fontsize=10)
    ax.set_yticks([])
    ax.set_xticks([0, 200, 400, 600])
    ax.set_xlim(0, 720)
    ax.set_ylim(-0.6, len(parts) + 0.5)
    ax.grid(axis="x", color=GRID, lw=0.8)
    ax.set_xlabel(t["grams"])
    save(fig, AERO_ARTICLE, "mass", lang)
    return x


def fig_planform(lang, t):
    secs = viscous[B]["sections"]
    y = np.array([s["y"] for s in secs])
    le = np.array([s["le"][0] for s in secs])
    te = np.array([s["te"][0] for s in secs])
    hinge = np.array([s["le"][0] + s["chord"] * s["x_hinge"] if s["elevon"] else np.nan for s in secs])
    has = ~np.isnan(hinge)
    fig, ax = plt.subplots(figsize=(5, 3))
    fig.subplots_adjust(left=0.15, right=0.98, top=0.98, bottom=0.17)
    for sign in (1, -1):
        ax.fill_between(sign * y, le, te, color="#f0f0f0", lw=0)
        ax.fill_between(sign * y[has], hinge[has], te[has], color=PALE, lw=0)
        for edge in (le, te):
            ax.plot(sign * y, edge, color=INK, lw=1.5)
        ax.plot([sign * y[-1]] * 2, [le[-1], te[-1]], color=INK, lw=1.5)
    neutral = viscous[B]["Xnp_mm"]
    for x, color, name, dy, va in ((neutral, ORANGE, t["np_"], 8, "top"), (260, BLUE, t["cg"], -8, "bottom")):
        ax.plot([-690, 690], [x, x], color=color, lw=2)
        ax.text(0, x + dy, f"{name}: {x:.0f} mm", ha="center", va=va, fontsize=10)
    ax.text(480, 535, t["elevon"], ha="center", va="center", fontsize=10, rotation=-15)
    ax.set_xlim(-700, 700)
    ax.set_ylim(640, -15)
    ax.set_aspect("equal")
    ax.set_xlabel(t["span"])
    ax.set_ylabel(t["behind"])
    ax.grid(color=GRID, lw=0.6)
    save(fig, AERO_ARTICLE, "planform", lang)


SECTIONS = {m: section_loop(m, 550.0) for m in (B, B + CC)}
for lang, strings in T.items():
    fig_section(lang, strings)
    fig_trim(lang, strings)
    fig_drag(lang, strings)
    fig_planform(lang, strings)
    known = fig_mass(lang, strings)
print(f"known mass {known} g")
