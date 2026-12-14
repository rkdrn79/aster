---
summary: 'Writing the drawing script with the kit: file locations, commands, habits, worked examples, ids, layout helpers.'
when: Starting or fixing a figure's drawing script, or when you need a kit function, a template or a worked example.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:kit|run|new|list|parts?|measure|refresh)\b
  paths:
    - '**/*.figure.mjs'
    - '**/aster-figures-kit.mjs'
  prompt:
    - figure script
    - figures new
    - figures run
    - figures kit
    - kit examples
    - drawing script
    - openfigure
    - aster-figures-kit
    - editable shapes
    - excalidraw scene
    - redraw this figure
  ko:
    - 그림 스크립트
    - 피규어 스크립트
    - 편집 가능한 도형
    - 엑스칼리드로
    - 다시 그려
    - 키트 예제
---

# Draw with the kit

Read this when you write or fix a figure's script, or look for a kit function, template or worked example.

## Why

A figure is an Excalidraw scene of editable shapes made by one script, so it can be regenerated, restyled and checked. The kit measures text, snaps to an 8-unit grid and routes arrows.

## Do

Figures live in `<record root>/figures/<slug>.excalidraw` (`.aster/figures/`, or `research/figures/` in an older project; `figures list` shows where each is). The script is `<figures>/src/<slug>.figure.mjs`, a plot's `<figures>/src/<slug>.plot.py`.

Commands (`H` is the folder `aster research harness-path` points into):

```bash
node H/cli.mjs figures refs --figure <slug> --for "<what it shows>" [--pin <ids>] # 2–3 reference figures to follow, BEFORE drawing; pinned ones first
node H/cli.mjs figures careful --figure <slug> [--start --rounds N | --sketches "…" | --chose s<k> | --review | --round <k> --fixes "…" | --done "…"]  # careful drawing: sketches, then the art director's rounds
node H/cli.mjs figures art --figure <slug> [--part <name> (--gen --aspect W/H [--ref data/<figure>/x.png] | --from <png> | --prep) [--split] [--soft]]  # hybrid: textless generated art, keyed, with a grid to read anchors (figures kit art)
node H/cli.mjs figures kit [topic|name,…] # an index of the kit; a topic or names give options, defaults, bind targets
node H/cli.mjs figures kit colors          # the colour presets with their hex values and rules
node H/cli.mjs figures kit examples [name] --figure <slug> # worked scripts, laid out for your page
node H/cli.mjs figures context [--manuscript <tex>] [--figure <slug>]  # sections and run-in headings of that manuscript
node H/cli.mjs figures run --figure <slug>  # runs the script (writes the portable aster-figures-kit.mjs shim beside it)
node H/cli.mjs figures list | figures show [--figure <slug>]     # page, style, script, elements
node H/cli.mjs figures new --name "Method overview" [--size single|double|WxH] [--style graphite]
node H/cli.mjs figures check [--figure <slug>] [--area <frame id>]  # layout lint; ERRORs must go
node H/cli.mjs figures critique [--figure <slug>]  # the design pass: focus, colours, repeats, sizes; the cuts to make
node H/cli.mjs figures preview [--figure <slug>] [--wait 90]       # waits for Aster's PNG, prints it
node H/cli.mjs figures edits --figure <slug> [--release <id>]      # the person's hand edits, kept over your script
node H/cli.mjs figures edit --figure <slug> --set <id>.<prop>=<value> [--set …]  # a few direct changes, no rerun
node H/cli.mjs figures publish --figure <slug> [--replace]          # only when the person asks: copies the PDF to the paper
```

Also: `figures measure "TEXT" [--size N] [--box]` (how wide a label prints), `figures parts` and `figures part NAME` (ML diagram parts), `figures reference` (a recreation's scale and colour regions), `figures refresh` (diagrams take re-rendered plots), `figures plot style` (the colours plots take).

**Draw with the kit.** One Node script, `<figures>/src/<slug>.figure.mjs`, imports the kit through
the shim beside it (`./aster-figures-kit.mjs`) and draws the whole figure; run it with `figures
run`. `figures kit` prints a one-line index of every function; `figures kit <topic|name>` (or
`box,arrow`) prints their options and defaults, so there is no need to read the kit's sources.
Adding an id that exists replaces it (arrows bound to it stay bound), so rerun the script after
each fix; an id used twice in one run is an error. Lay items out (`row`, `column`, `align`,
`distribute`) before drawing the arrows between them.

<!-- prettier-ignore -->
```js
import { openFigure } from './aster-figures-kit.mjs' // the portable shim, never H's path
const fig = await openFigure(new URL('../method.excalidraw', import.meta.url)) // beside src/
fig.reset() // a full redraw: clears all but the page and its areas
fig.style('generative') // the paper's world; 'graphite' only for a minimal figure
const seq = fig.tokens({ id: 'in', x: 16, y: 240, boxed: false,
  items: ['A', 'cat', '<BOI>', { image: 'cat', view: { x: 0, y: 0, w: 0.5, h: 0.5 } }, '<EOI>'] })
fig.box({ id: 'tf', label: 'Transformer', x: 16, y: 170, w: seq.width, h: 44, bar: true, color: 'model' })
for (const t of seq.cells) fig.arrow({ id: `${t.id}-up`, from: [t.x + t.w / 2, 236], to: [t.x + t.w / 2, 218] })
fig.box({ id: 'enc', label: 'encoder', math: 'E_\\theta', x: 340, y: 40, color: 'a' })
fig.focus(['enc']) // the contribution: it alone takes the accent; everything else ink on white
console.log(await fig.save()) // { errors, warnings, notes }
```

**Worked examples first.** Start a hard figure from the closest worked example: `figures kit
examples` lists whole, short scripts (rays through image planes, a ray beside a cone and its
Gaussians, a tri-plane, a camera rig, Swin windows, a lit 3D scene, volume boxes, a U-Net with skips,
state lanes fanning out, an agent loop with feedback, score distillation back through a renderer, a
diffusion teaser, a loss landscape, a dense block with skip arcs, token maps by scale, memory tiers
and tiles, a filmstrip cascade); `figures kit examples <name> --figure <slug>` prints one laid
out for your figure's page (they read `fig.page`) and says how it fits there; copy it, then change
it.

## Don't

- Import the kit through H's absolute path; the shim `./aster-figures-kit.mjs` is portable (`figures new` and `figures run` write it).
- Draw a flat image, a text-only box for data, or `\includegraphics` of a picture of the figure.

## Checklist

- [ ] `figures kit` index read, then `figures kit <topic|name>` for the calls used.
- [ ] Items laid out (`row`, `column`, `align`, `distribute`) before the arrows; every item has an id.
- [ ] `figures run` printed no kit warning left unfixed.
- [ ] The script is saved at `<figures>/src/<slug>.figure.mjs` and committed.

## Recovery

- The script exits non-zero: the message names the call; `figures kit <name>` shows its options.
- Page too small or too large: `fig.setPage({ heightIn })` only on a page you sized yourself; a page the person or Aster set stays.
