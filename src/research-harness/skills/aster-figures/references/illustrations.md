---
summary: Vector illustrations of physical things (robot arm, GPU rack, camera rig) with one look, role colours and native labels.
when: 'The reader must recognise a physical object or a place: robots, devices, racks, sensors, rooms, workcells.'
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:illustrations?|draw)\b
  prompt:
    - illustration of a robot
    - robot arm figure
    - gpu rack figure
    - camera rig illustration
    - sensor illustration
    - workcell figure
    - vector illustration
    - figures kit illustrations
    - systems teaser illustration
  ko:
    - 논문 일러스트
    - 벡터 일러스트
    - 로봇 팔 그림
    - gpu 랙 그림
    - 장치 그림
    - 센서 그림
    - 작업 공간 그림
---

# Illustrations of physical things

Read this when the reader must recognise an object or a place, not for decorating a block diagram.

## Why

Robotics, dataset, embodied and systems teasers show real things: an arm, a rack, a camera rig, a room the agent moves in. One look, one projection and one light make a scene read as drawn by one hand; clip art scattered at random does not.

## Do

**Illustrations.** Illustrate when the reader must recognise a physical thing: a robot arm, a GPU
rack, a camera rig, a sensor, a phone, a room the agent moves in (robotics, dataset, embodied
and systems teasers, overviews, pipelines). Never to decorate a block diagram, and
never a robot head for "the model", a brain for reasoning, a bulb, glow or sparkles; when the paper
has its own photos, use them (`image({ src })`). `figures kit illustrations <words>` searches the
drawn objects and bundled assets; `fig.illustration({ id, asset, x, y, w | h, roles, options })`
places one as a single vector image that repaints with the palette (`figures kit illustration`).

- One look for the whole figure, set first: `fig.illustrationStyle({ style, view, light })`.
  `flat` (no outlines, three tones from one light; teasers, pipelines, compute and data) is the
  default; `tonal` (thin same-hue outlines) suits close-ups of devices; `line` (ink outlines) method figures and the
  outline preset; `mono` print-mono. One projection (`iso` for objects and rooms, `oblique` for
  planes and stacks) and one light (`left`).
- Colour by role: objects are neutral; the accent goes on the one part the paper is about (the
  dataset, the arm being trained). `roles: { accent: 'neutral' }` quiets an object, `{ accent:
  'second' }` marks the other actor (the annotator, a baseline). At most two meaningful hues on
  the objects; in a world they are its `a` and `b`, and its tinted grays warm the bodies.
- Compose a scene rather than scattering clip art: `{ scene: [{ asset, at: [x, y, z], scale }],
  ground: 'tile' | 'room' }` in about-centimetre units, objects on the floor or on a `table`
  (`legs: false` is a workcell), shadows automatic, a path on the floor with a `{ layer: 'floor',
  draw: (b) => b.path(points, { dash }) }` item. Make each object 0.4 in tall or more at print.
- Labels stay native text outside the picture, in one column, joined by `fig.leader({ to:
  placed.anchors['arm.gripper'], at, text })` (a right-angle leader ending in a dot); arrows meet
  the picture's box. Leaders never cross another object.
- No asset fits: draw it with the builder in `draw: (b) => …` (box, cylinder, tube, sphere, prism,
  block; `figures kit draw`): fronts on the lit +y side, a shadow first, neutral bodies, the accent on
  one part, no text inside. Render, look at the print-size preview, fix, at most three rounds.
- `figures check` warns on mixed looks, lights or projections, lines under 0.25 pt, more than two
  hues, glow and clichés.

- `figures kit illustrations <words>` searches the drawn objects and bundled assets, `figures kit illustration` prints the calls, `figures kit draw` the builder. Prefer compute, data, device and scene objects that an AI or ML paper shows; use the paper's own photos with `image({ src })` when it has them.

## Don't

- Illustrate to decorate a block diagram, or draw a robot head for "the model", a brain for reasoning, a bulb, glow or sparkles.
- Mix looks, lights or projections in one figure; use lines under 0.25 pt; use more than two meaningful hues on objects.
- Put text inside the picture.
- Make an object smaller than 0.4 in tall at print.

## Checklist

- [ ] `fig.illustrationStyle` set once: `flat` (default), `tonal`, `line` or `mono`; one projection; one light.
- [ ] Objects neutral; the accent on the one part the paper is about.
- [ ] Labels are native text in one column, joined by leaders that never cross another object.
- [ ] Render, look at the print-size preview, fix; at most three rounds.

## Recovery

- No asset fits: draw it with the builder in `draw: (b) => …` (fronts on the lit +y side, a shadow first, neutral bodies, no text inside).
- `figures check` warns on mixed looks or clichés: unify the look first, then remove the cliché.
