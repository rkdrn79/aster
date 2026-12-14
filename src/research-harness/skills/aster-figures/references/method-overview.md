---
summary: 'Designing a method overview from the method section: brief, spine layout, the naming detail, data glyphs, templates.'
when: Starting any new figure of a method (Figure 2), from a method section or a typed request.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:new|context|refs\b[^\n]*--kind\s+method-overview)\b
  kinds:
    - method-overview
  prompt:
    - method overview figure
    - method figure
    - overview figure
    - draw the method
    - method diagram
    - framework figure
    - figure for the method section
    - draw our method
  ko:
    - 방법 도식
    - 메서드 그림
    - 방법론 그림
    - 전체 개요도
    - 프레임워크 그림
    - 방법 개요 그림
    - 제안 방법 그림
---

# Method overview figures

Read this when you draw a method figure from a method section or a request.

## Why

A figure from a typed request drifts toward a generic flowchart. A three-line brief, a spine that makes the data visible, and the one detail that names the method are what separate a paper figure from a box diagram. In the benchmark the gains came where templates and worked examples carried the figure; fresh agents used defaults, not opt-in features, and plain boxes in place of glyphs lowered scores.

## Do

1. `figures context [--manuscript <tex>]`, read the method text, `figures refs …`, then write the brief in the chat before drawing.
2. Start from the closest template or worked example (`figures kit templates`, `figures kit examples`), not an empty script.

**Design before drawing.** For a new figure, from a method section or a typed request, first
write a three-line brief in the chat: the one idea a reader must get in five seconds; the data
the method operates on; the hero (the contribution) and what you leave out (tokenizer, patchify,
output embeddings and other routine steps become an arrow label or nothing). Then pick the layout
that makes the data its spine: a sequence through one shared model (a token strip of real words,
special tokens and image patches under a wide model bar, outputs above); two branches meeting at
their loss (teacher and student, online and target encoder with stop-grad); stacked blocks with
one block in detail; encoder → latent → decoder; frames unrolled in time; masked and unmasked
patch grids side by side. Draw the data, not a box naming it: never a "Text", "Image" or "Video"
box, a document icon or a crossed-out placeholder. Run `figures context`: if the manuscript has
no section on what you are asked to draw, say so and what you assumed; if a request conflicts
with the method's definition, follow the method and say so. If the person or Aster set the page
size, keep it and fill it; resize only a page you sized yourself. Do not ask about the page size
or offer another one (no "should I shrink it to 2.8 in?"): only when `figures check` prints a note
that the drawing leaves the page sparse, suggest that size once in your reply. Mark a deliberate
choice instead of working around the lint: `intentional: true` on a box whose size means
something, `fig.allow('uneven-spacing', ids)` or `fig.allow('empty-region', { x, y, w, h })`,
and say why in your reply. Scripts import the kit through `./aster-figures-kit.mjs` (a shim
`figures new` and `figures run` write), never through H's absolute path.

**Drawn, not boxed.** Draw the concept, not a box: a tensor or feature volume as a cuboid with its sizes (`fig.tensor`),
feature maps as stacked planes or a shrinking staircase (`fig.planes`), multi-scale tokens as maps
on a pedestal (`fig.tokenMaps`), a voxel grid (`fig.voxelGrid`), a video as a 3D filmstrip
(`fig.filmstrip`), memory tiers as a pyramid (`fig.pyramid`), a tiled matrix with its loops
(`fig.tiledMatrix`), dense skips as curved arcs (`fig.skipArcs`), tokens as one row of pills
(`fig.pills`), scenes with rays and cones in `fig.perspective`; `figures kit drawn` lists them, all
in one oblique view, and their colours that encode values (a tier, a source layer, a picture's
pixels) stay as drawn under the design pass.

- The one detail that names the method, drawn: the masking step, the time axis, which positions
  the loss covers, a zero-initialised gate ("α = 0"), the conditioning inputs (timestep and class
  label).

- Data glyphs: the project's own sample images (`image({ src })`) when it has some; otherwise CC0
  photos stand in (`image({ kind: 'cat' })`): ask the person for a few samples or a dataset
  folder. Icons (`icon`, `figures kit icons`) are left out in the paper look: name actors,
  modalities and tools in words or draw them as what they are (a cylinder for a store, pages for
  documents); an icon only when the person asks (`icon(name, { asked: true })`) or in an
  illustrated teaser. Common architectures have templates (`template('transformer' | 'moe' | 'lora'
  …)`, `figures kit templates`); vary a template to the paper rather than copying its default
  (`template('dit', { h, w, tokens, variant: 'adaLN-Zero' | 'in-context' })` fills a tall page
  and shows the latent tokens in and out). The person's saved parts are in `figures kit
  library`, and `savePart(name, ids)` saves one when they ask.

## Don't

- Draw a "Text", "Image" or "Video" box, a document icon or a crossed-out placeholder: draw the data.
- Include routine steps (tokenizer, patchify, output embeddings) as boxes: an arrow label or nothing.
- Ask about the page size or offer another one.
- Work around a lint finding; mark a deliberate choice and say why.

## Checklist

- [ ] Brief written: the one idea, the data, the hero and what is left out.
- [ ] Layout makes the data the spine.
- [ ] The detail that names the method is drawn (the masking step, the time axis, which positions the loss covers, a zero-initialised gate, the conditioning inputs).
- [ ] Data glyphs use the project's own images when it has some.
- [ ] Check, preview, critique loop run; at most three rounds.

## Recovery

- No section on the method in the manuscript: say so and what you assumed.
- The request conflicts with the method's definition: follow the method and say so.
- A template does not fit the page: scale it with `h` or `size`, or fill a box with `fit: { w, h }`.
