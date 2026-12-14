---
summary: 'Method pipelines and model architectures as structure: U-Net, state fan-out, encoder-decoder, shapes, templates.'
when: Drawing a model architecture, a method pipeline or a system block diagram whose paper names structural motifs.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:kit\s+(?:structure\b|templates\b|(?:examples\s+)?(?:unet|unet-skips|state-fanout|encoder-pair|dense-stack|transformer|moe|dit|two-stream|lora|qformer|clip|vq)\b)|refs\b[^\n]*--kind\s+(?:pipeline|architecture|architecture-block|systems)\b)
  kinds:
    - pipeline
    - architecture
    - architecture-block
    - systems
    - unet
    - transformer
    - encoder-decoder
  prompt:
    - pipeline figure
    - pipeline diagram
    - architecture figure
    - architecture diagram
    - model architecture figure
    - network architecture diagram
    - block diagram
    - system diagram
    - u-net figure
    - skip connection figure
    - encoder-decoder figure
    - draw the architecture
    - state fan-out
  ko:
    - 파이프라인 그림
    - 파이프라인 도식
    - 아키텍처 그림
    - 모델 구조도
    - 구조도
    - 블록 다이어그램
    - 스킵 연결 그림
    - 인코더 디코더 그림
---

# Pipelines and architectures

Read this when the figure is a model architecture, a method pipeline or a system diagram.

## Why

A row of identical boxes says nothing. Published architecture figures show the structure the text names: the U-shape and its skips, the state that fans out into several parts, the loop that returns. Without it a figure reads as a generic flowchart, and `figures check` warns (`uniform-look`, `missing-loop`, `missing-fanout`, `missing-link`).

## Do

1. `figures refs --figure <slug> --for "<the architecture>" --kind architecture` (or `pipeline`, `systems`); then `figures context` for the method text.
2. List the structural motifs the paper's text names in the design brief and draw each as structure (below).
3. Start from a template or worked example and vary it to the paper (last paragraph).

**Structure first.** In the design brief, list the key structural motifs the paper's text names,
then draw each as structure, never as a row of boxes (`figures kit structure`):

- a U-Net or encoder–decoder: its U-shape (or LDM's hourglass), the resolution levels and the
  skip connections between matching levels: `fig.unet({ shape: 'u' | 'hourglass', levels,
  resolutions, blocks })`, wired in at `in` and out at `out`; its cards fit their labels (side by
  side, or stacked in a half on a small page) and take your own `{ label, color }`, so never
  redraw the U-Net by hand (`figures kit examples unet-skips`);
- a state that fans out (Mamba's N state lanes into A, B_t and C_t; one embedding into several
  heads): draw every wire, never one block for all of them. `fig.rails({ from, to, ys, through:
  [bars] })` runs N lanes through each bar so every component meets every bar with no crossing,
  in the state's hue at the `side` weight (thin, never heavy black bars); `fig.bus` wires one box
  to several (or several to several) port to port in nested elbows; one `fig.fork` sends the
  projection into the bars (`figures kit examples state-fanout`). Two encoders with two outputs
  each always cross: outline the pair as one block and run one bus from it (`encoder-pair`);

Record them before drawing: `fig.structure({ loops: [[ids in order]], fanouts: [{ from, to }],
skips: [[from, to]], feedback: [[from, to]], text: '<the sentence from the paper>' })`.
`figures check` warns `missing-loop`, `missing-fanout` or `missing-link` for each one the drawing
does not connect, says when a loop's items sit in a row, and warns when the text says the method
loops but no cycle is drawn.

**Shapes and arrows that carry meaning.** Hand-drawn figures do not draw every part as the same
pastel rounded box with black arrows (`uniform-look` warns). Give a shape its meaning: a
trapezoid for an encoder or decoder, `fig.cylinder` for a store (a memory, a skill library, a
replay buffer), a `stack` for a set, a `node` or plain text for an operation (⊕, concat,
softmax), boxes for modules. Where the paper tells flows apart, colour arrows by what flows, in
the world's tones: `role: 'cond'` (conditioning, retrieval, a side input; ink in the paper look), `'grad'` (gradients,
backpropagation), `'feedback'` (an output fed back), `'good'` / `'bad'` (a check that passes or
fails), `'skip'` (skip connections, dashed); the rest stay `data`. Two or three coloured roles
read hand-made; never colour every arrow, and keep one quiet shape language.

**Templates and examples.** Vary a template to the paper rather than copying its default: `figures kit templates` lists `transformer`, `moe`, `lora`, `qformer`, `clip`, `vq`, `diffusion`, `unet`, `kvcache`, `dit`, `two-stream`, `rl`, `agent`, `rag`, `preference`, `reflexion`, `prompting`, `trajectory`; `figures kit examples` has `unet-skips`, `state-fanout`, `encoder-pair`, `dense-stack`, `var-scales`, `memory-tiles`, `video-cascade` (`--figure <slug>` lays one out for your page). Templates scale with `h` / `size` or fill a box with `fit: { w, h }`; transformer has `variant: 'post-norm'`; `two-stream` draws two token streams meeting at one joint attention (MM-DiT, SD3).

## Don't

- Redraw a U-Net, a dense block or a state fan-out by hand when the kit has it.
- Draw one block for all the wires of a fan-out; draw every wire.
- Run two encoders with two outputs each across each other: outline the pair as one block and run one bus from it (`encoder-pair`).
- Colour by component type; attention, FFN and norm stay ink on white.

## Checklist

- [ ] Each structural motif named in the text is drawn as structure and recorded in `fig.structure`.
- [ ] Module boundaries are panels with "×N" markers; one block in detail where the text asks.
- [ ] Shapes carry meaning: trapezoid encoder or decoder, cylinder store, stack for a set, node for an operation.
- [ ] One reading direction (left to right for pipelines, bottom to top for stacks).

## Recovery

- `missing-loop`, `missing-fanout`, `missing-link`: the structure was declared but not connected; connect it or correct the declaration.
- `uniform-look`: vary shapes by meaning and keep arrows by what flows, two or three roles at most.
- Two encoders with two outputs always cross: use `encoder-pair`.
