---
summary: '3D scenes in perspective: rays, cones, cameras, volumes, photos on planes; straight cameras, one view per figure.'
when: 'The method lives in 3D and the reader must see where things are in space: rays through pixels, camera rigs, tri-planes, voxel grids.'
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:perspective\b|illustration\b|examples\s+(?:pixel-rays|ray-cone|triplane-render|multiview-rig|swin-vit|object-scene|volume-boxes)\b)
    - (?:cli\.mjs|aster research)\s+figures\s+refs\b[^\n]*--kind\s+(?:3d-vision|3d-scene)\b
  kinds:
    - 3d-scene
    - 3d-vision
    - perspective
  prompt:
    - 3d scene
    - perspective scene
    - camera rig
    - nerf rays
    - rays through pixels
    - view cone
    - tri-plane
    - voxel grid figure
    - volume rendering figure
    - 3d figure
    - nerf figure
    - gaussian splatting figure
    - camera frustum
  ko:
    - 3d 장면
    - 3d 그림
    - 3d 도식
    - 원근
    - 카메라 리그
    - 광선 그림
    - 볼륨 렌더링 그림
    - 복셀 그림
---

# 3D perspective scenes

Read this when the method lives in 3D and the figure needs a scene, not parallel lines or flat wedges.

## Why

Rays, cones, camera rigs, tri-planes and stacked feature maps mean nothing as squares in a row. One scene is one vector image through one camera; labels, arrows and boxes stay native around it. Crooked 3D was a standing complaint, so planes stand upright, vertical edges stay vertical, the camera never rolls, and panels that compare share one view.

## Do

When the method lives in 3D (rays through pixels, cones, cameras around an object, tri-planes,
voxel grids, stacked feature maps), draw the geometry in 3D with `fig.perspective`
(`figures kit perspective`), never as parallel lines, flat wedges or squares in a row. One scene is
one vector image through one camera; labels, arrows and boxes stay native around it.

**When to reach for 3D.** Draw in 3D when the reader must see where things are in space or what
light and a camera do to them: rays and cameras, volumes holding a field, objects a robot acts on,
a surface whose shape is the point. A pipeline of modules stays flat even when its data is 3D; a
scene that only decorates stays out. One look for every 3D part, set first: `b.look({ shading:
'cel', outline })` for an illustrated scene, objects on a `b.floor` with a `b.light({ at })` so they
cast shadows (a depth cue `figures check` counts), meshes for objects (`b.lathe` a cup, `b.ellipsoid`
a ball, `b.blob` a cell, `b.tube` a path, `b.surface` a landscape, `b.mesh` anything else), splats
(`b.gaussian`) for Gaussians, and pictures on faces (`b.box({ photos })`, `photo: { wash }`).
Panels showing one geometry share a camera with `fig.perspectives({ scenes })`. Fields rendered
by a camera are the `volume-boxes` template (`figures kit examples object-scene, volume-boxes`).

- _Straight, as a designer draws_: the camera never rolls and stays upright (two-point
  perspective), so every vertical edge prints vertical; image planes, photos and pixel grids
  stand upright (`facing` turns a plane round the vertical only); tri-planes and boxes stay
  axis-aligned on one ground; rays and cone axes run level or gently rising into the scene. Never
  pass `upright: false`, an `up`, or a steep or upward look to make a scene "dynamic": it reads
  crooked.
- _Pick a view, not angles_: `view: 'three-quarter'` (the default, 35° round and a little above),
  `'side'` (depth runs left to right: rays and cones receding; mip-cone's default, turned toward
  three-quarter in a tall panel), `'front'` (front faces square-on: a
  rig round an object), `'top-oblique'` (a cabinet oblique from above where every copy looks the
  same: Swin and feature-map stacks, tri-planes, a row of volume boxes; the templates' default for
  those). Free `azimuth`/`elevation` snap to 5° steps and the elevation to 0–40° (a kit note
  says so). Use **front** (`camera: 'front'`, flat) when the paper's figure is 2D (Instant-NGP's
  grid) or depth adds nothing; a pipeline of boxes stays flat, only its 3D parts become scenes.
- _One view per figure_: panels that compare (NeRF vs Mip-NeRF, (a) vs (b), Swin vs ViT) go in one
  `fig.perspectives` row or share with `like: '<first scene>'`: one camera, one scale and one
  baseline, so the camera glyphs, planes and o of every panel line up. Size each scene's box to
  the scene so it fills about 70–85% of it (a long cone or row of boxes: a wide, short box).
  Azimuth runs round the scene seen from above: 0 looks from the right, -90 from the viewer's
  side, 90 from behind; a NeRF pose sits 35–60° to one side of the viewer (defaults -140, -55).
- _Photos on planes_: put the paper's own pictures on the planes (`photo: 'data/…png'`, `crop`
  to the subject, `opacity` 0.4–0.6 for a scene photo floating in a box); they are mapped in true
  perspective. Make each photo plane at least 0.6 in across at print, or show the picture flat
  beside the scene.
- _Looks, by default_: the house light from the upper left, soft fills under ink edges (look
  `'line'`), meshes in two tones with outlines, planes turned from the light a little darker, and
  on a `b.floor` every solid's cast and contact shadow. `fig.perspective({ look: 'flat' })`,
  `b.look({ planes: false })` and `b.floor({ shadows: false })` turn them off.
- `figures check` warns when a perspective scene has fewer than two depth cues (add a dotted box, a
  floor, a lit solid, overlapping planes), a photo plane prints under 0.6 in, two panels use
  different cameras, rays run parallel where a pinhole makes them meet, a vertical edge prints
  more than 2° off vertical (`perspective-tilted-verticals`, `perspective-rolled-plane`), or a
  scene covers under half of its box (`perspective-small-scene`).

## Don't

- Pass `upright: false`, an `up`, or a steep or upward look to make a scene "dynamic": it reads crooked.
- Draw a pipeline of modules in 3D because its data is 3D; only the 3D parts become scenes.
- Put text inside the scene, or Gaussians inside a cone (two stages are two scenes and an arrow).

## Checklist

- [ ] The camera never rolls; vertical edges print vertical (`perspective-tilted-verticals`, `perspective-rolled-plane`).
- [ ] At least two depth cues: a dotted box, a floor, a lit solid, overlapping planes.
- [ ] Panels that compare share one camera and one scale.
- [ ] The scene fills about 70 to 85% of its box.
- [ ] Photo paths are project-relative (`data/<figure>/x.png`).

## Recovery

- `perspective-small-scene`: shrink the box to the scene, or enlarge the scene.
- Rays run parallel where a pinhole makes them meet: use the template's anchors rather than hand-set rays.
- A scene prints crooked: remove any custom angle, take `view: 'three-quarter'` or `'side'`.
- Use `view: 'front'` (flat) when the paper's own figure is 2D, as Instant-NGP's grid.
