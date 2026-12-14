---
summary: 'The pre-render check of a figure against the method text: signs, directions, scope, a worked example, asymmetry.'
when: Before the first render of a figure drawn from a method, and again before saying it is finished.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:context|critique)\b
  prompt:
    - check the figure against the method
    - figure matches the method
    - figure is wrong
    - figure disagrees with the text
    - does the figure match
    - verify the figure
    - correctness of the figure
  ko:
    - 방법과 일치하는지 그림
    - 그림이 맞는지
    - 그림 검증
    - 그림의 부호
    - 논문 내용과 다른 그림
---

# Check the figure against the method

Read this before you render a figure drawn from a method section, and before you call it finished.

## Why

Requests and memory are wrong more often than the paper's definition. These slipped before: a centring written "+c" that the method subtracts, a memory read drawn backwards, a missing target edge. When the request and the method's text disagree, draw the definition and say so in the reply.

## Do

1. `figures context [--manuscript <tex>]` lists the sections and run-in headings; read the method text for what you draw. If the manuscript has no section on it, say so and say what you assumed.
2. Go down the list below against the drawing; fix, then render.

**Before you render, check correctness against the method's text**, not the request's
wording: when they disagree, draw the definition and say so in your reply. These slipped before:

- Signs and relations: DINO's centering subtracts (−c) even if a request says "+c"; a sampled
  init is `A ∼ N(0, σ²)`, never `=`; noise is added at a ⊕ node, not a bare junction.
- Direction: memory is read into the actor (memory → Actor) and written by reflection
  (reflection → memory); the mask is derived from y to x (V-JEPA); next-token targets are
  shifted by one (each output sits over its source token and is the next one; positions without
  a loss stay empty slots).
- Every target has an incoming edge from its true source; masked-only targets and stop-grad are
  drawn; every intermediate tensor is labelled; stages are linked (the SFT model initialises the
  PPO policy).
- Scope: everything the request names is there (all of CLIP's panels, zero-shot included).
- One worked example: the same image, clip or prompt runs through every stage (a pipeline's
  thumbnails, REPA's alignment), so the reader follows one thing.
- One reading direction: left to right for pipelines, bottom to top for stacks; no second row
  that reads right to left. A cycle runs clockwise with the environment at the bottom.
- Size carries meaning: draw the method's asymmetry into the geometry. MAE's decoder is about a
  third of the encoder; LoRA's W is square beside an r-wide waist; DINO's student and teacher
  are the same width, the teacher's histogram sharp and the student's flat; Switch's router
  picks a non-adjacent expert. Inputs take at most a quarter of the width; empty boxes shrink.
- Colour by meaning, not by type: the accent on the contribution only, one more hue only for a
  declared dimension (modality, stream, trainable vs frozen), never one tint per operation type
  (attention, FFN, norm stay ink on white); predictions and targets marked the same way
  throughout; velocity or noise outputs drawn as images, not feature grids; concrete data (video
  frames on a time axis, captions that match their thumbnails).
- Structure: module boundaries as panels, "×N" markers, consistent arrow weights. Frame only the
  groups a reader must see as one (two or three a figure) with a thin square line; never a gray
  rounded card around every stage: whitespace and a title separate the rest.
- Legibility and space: text 7 pt or more at the final width; token chips, patches and crops
  24 units or more; a lone input image about a tenth of the page width; no box more than 60%
  empty; no placeholder that shows nothing (a blank thought box, a ghost output: show words,
  cells or a thumbnail at 3:1 or more). Crop to the content and fill the page (about 2:1 to 3:1,
  under a fifth of it blank), with short connectors. When the page was set for you, fill it and
  keep it.
- The loss sits beside the two things it compares, one short link each, never across a data
  arrow and never as a name floating on its own.

## Don't

- Follow the request's wording over the definition.
- Leave an intermediate tensor unlabelled, or a target without its true source.
- Draw only some of the parallel parts: if every answer is a token sequence or every stage has a count, draw it on every one.

## Checklist

- [ ] Signs, directions, scope and stage links match the method text.
- [ ] One worked example runs through every stage.
- [ ] The method's asymmetry shows in the geometry.
- [ ] Every number in a label (a count, a size) matches the text.

## Recovery

- Request and method disagree: follow the method, say so in one sentence in the reply.
- The method text is missing or vague: ask once for the section, else draw from the request and state the assumptions.
