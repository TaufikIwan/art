# Atelier · Generative Art Studio

Two clean, dependency-free art tools that share one studio aesthetic.

- [`index.html`](./index.html) — **White Web Atelier**: a 2D, cursor-reactive
  generative-art canvas with dot-glue, spider-web threading, and six
  alternative art models (constellation nerves, paper topography, crystal
  fracture, ink-calligraphy field, swarm bloom).
- [`builder.html`](./builder.html) — **Voxel Atelier**: a 3D voxel builder for
  cube-by-cube artwork with soft shadows, four moods, an aesthetic palette,
  undo/redo, autosave, JSON save/load, and PNG export. Built on
  [Three.js](https://threejs.org/) loaded from a CDN — still fully static.

Both pages run from plain HTML, CSS, and JS — no bundler, no install step.

## Run locally

```bash
python3 -m http.server 4173
```

Then open:

- `http://127.0.0.1:4173/` — White Web Atelier (2D)
- `http://127.0.0.1:4173/builder.html` — Voxel Atelier (3D)

## Voxel Atelier controls

- **Build / Erase / Paint / Pick** — switch tools from the left panel or
  press <kbd>B</kbd>, <kbd>E</kbd>, <kbd>P</kbd>, <kbd>I</kbd>.
- **Click** an empty cell or another cube’s face to place a voxel.
  Hold <kbd>Shift</kbd> in any tool to erase.
- **Right-drag** to orbit, **scroll** to zoom.
- **<kbd>1</kbd>–<kbd>9</kbd>** — pick palette swatch.
- **<kbd>Ctrl</kbd>+<kbd>Z</kbd>** / **<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>**
  — undo / redo.
- **Save / Load** — round-trip your scene as JSON.
- **Export PNG** — capture the current view as an image.

The active scene autosaves to `localStorage`, so refreshing keeps your work.

## Quality check

```bash
npm run check
```

Runs `node --check` against the JS files for fast syntax validation.
