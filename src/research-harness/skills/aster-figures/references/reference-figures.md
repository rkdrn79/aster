---
summary: Picking 2 to 3 reference figures before drawing with figures refs, pinned references, and the references switch.
when: Before drawing a new figure, or when the request says references are off, pinned or a folder is set.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+refs\b
  paths:
    - '**/.aster/figures/references.json'
    - '**/figure-references/**'
  kinds:
    - 3d-vision
    - generative
    - architecture
    - embodied
    - method-overview
    - 3d-scene
    - pipeline
    - comparison
    - teaser
    - data-plot-as-diagram
    - architecture-block
    - systems
    - multi-panel-claim
  prompt:
    - reference figure
    - reference figures
    - figures refs
    - pinned reference
    - follow a reference figure
    - like the nerf figure
    - published figure to follow
    - references off
    - reference folder
  ko:
    - 레퍼런스 그림
    - 참고 그림
    - 참조 그림
    - 레퍼런스 고정
    - 레퍼런스 끄
    - 논문 그림처럼
---

# Reference figures first

Read this before you draw a new figure, and when the request says references are off or pinned.

## Why

Designers draw after a reference. `figures refs` prints the closest published figures as text recipes (layout, glyphs with their kit calls, colour roles, emphasis, type, hand-made details), so the agent copies a composition and a glyph vocabulary, never content. In the benchmark every agent used it, and the clear gains came where a recipe matched the figure.

## Do

1. `node H/cli.mjs figures refs --figure <slug> --for "<what the figure shows, in concept words>"`. `--kind` narrows it: a genre (`3d-vision`, `generative`, `architecture`, `embodied`, or a word such as `nerf`, `diffusion`, `robotics`) or a kind (`method-overview`, `3d-scene`, `pipeline`, `comparison`, `teaser`, `data-plot-as-diagram`, `architecture-block`, `systems`, `multi-panel-claim`).
2. `figures refs <id>` prints one recipe, `--list` all of them, `--count N` changes how many, `--exclude <ids>` drops some, `--pin <ids>` lists the pinned ones first.
3. Open each image it names, pick one, and name it in the design brief and in the chat.
4. Before you finish, open the print-size preview beside that image and fix the largest difference first.

**References first.** Reference first, as designers work: before drawing, run `figures refs --figure <slug> --for "<what
the figure shows, in concept words>"` (or `--kind 3d-vision | generative | architecture |
embodied`); it prints the 2–3 closest published figures with a recipe for each (layout skeleton,
glyphs with their kit calls, colour roles, emphasis, type, hand-made details) and the image to open
when a reference folder is set up: open each and look closely. Pick one and name it in the design
brief (`fig.design({ brief: 'Following <id>: …' })` and in the chat): follow its composition and
glyph vocabulary, never its content, words or pictures; a figure never follows its own paper's
figure (`figures refs` leaves it out). Before you finish, open your print-size preview beside that
reference image and compare: the concept drawn, not boxed; one story axis; one glyph family in one
view; colour for one meaning; pictures inside the drawing; the contribution leading by size. Fix the
largest difference first.

What `figures refs` knows: a recipe for each of the reference figures the person picked (NeRF,
Mip-NeRF, Plenoxels, Instant-NGP, EG3D, TensoRF, score-SDE, VAR, Make-A-Video, Mamba,
FlashAttention, S4, DenseNet, RT-2, PerAct), our own text, never the images. The images are other
papers' figures and stay on the person's computer: `ASTER_FIGURE_REFERENCES`, the project's
`.aster/figures/references.json` (`{ "library": "<folder>" }`) or Aster's app-data
`figure-references` folder, each holding `img/<id>.png` (or a `refs.json` that lists them). Without a
folder the recipes still print. It leaves out the figure's own paper (the page's `paper`, the
manuscript's title, a request that names the paper, `--exclude <id>`); never look for that image
yourself. `figures refs <id>` prints one recipe, `--list` all of them. The folder may also hold the
person's own images (`img/<id>.png`, added from Settings → Research): they have no recipe, so read
their layout, glyphs and colour roles from the image itself; `--list` names them, and references the
person pinned come first (`--pin <ids>`).

**The Figure agent's switches.** The Figures page has three switches per project (their defaults are
in Settings → Research): careful drawing (off by default), references (on when a reference folder
exists) and concept image (experimental, off; used one of two ways: concept → redraw, or
hybrid: generated art + vector text); each request says which are on. Careful drawing and
the concept image apply to whole figures (a new drawing, a redraw, Clean up), not to a change of an
area or a selection.

References off (the person's switch): skip `figures refs` and the comparison with a reference image; compose from the method itself and the closest worked example, and write "no reference" in the design brief.

Pinned references: when the person pins references, `figures refs --pin <ids>` prints those first (an image of their own has no recipe: read its layout, glyphs and colour roles from the image); follow one of them unless none fits the figure, and say why.

## Don't

- Copy a reference's content, words or pictures, or look for the figure's own paper's image: `figures refs` leaves its own paper out.
- Skip the step because the first query found nothing: retrieval is word-sensitive, so rephrase with the paper's own concept words and `--kind`.
- Force a poor match. The 15 recipes have no block-diagram architectures such as latent diffusion or SD3; say so and compose from the closest template or worked example.

## Checklist

- [ ] The brief names the reference followed, or says "no reference" when the switch is off.
- [ ] Its composition and glyph vocabulary are used; its content is not.
- [ ] The print-size preview was compared with the image.

## Recovery

- No images printed ("no image here"): the recipe text is enough; the folder is `ASTER_FIGURE_REFERENCES`, the project's `.aster/figures/references.json`, or Aster's app-data `figure-references`.
- A pinned id the folder lacks: `figures refs --list` names what exists.
