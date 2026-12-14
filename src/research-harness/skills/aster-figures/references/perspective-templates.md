---
summary: 'Perspective templates and worked scripts: nerf-rays, mip-cone, triplane, camera-rig, swin, hash-grid, volume-boxes.'
when: Starting a 3D figure from a template, or laying several scenes of one geometry in a row with one camera.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:examples\s+)?(?:nerf-rays|mip-cone|triplane|camera-rig|swin|hash-grid|volume-boxes|perspectives|pixel-rays|ray-cone|triplane-render|multiview-rig|swin-vit|object-scene)\b
  prompt:
    - nerf template
    - mip-nerf cone
    - ray and cone panels
    - tri-plane template
    - swin windows figure
    - hash grid figure
    - volume boxes
    - fig.perspective
    - fig.perspectives
    - camera rig template
    - glass boxes with a sun
  ko:
    - nerf 템플릿
    - 콘과 가우시안
    - 트라이플레인
    - 스윈 윈도우 그림
    - 해시 그리드
    - 볼륨 박스
    - 원근 템플릿
---

# Perspective templates

Read this when you start a 3D figure from a template, or put several scenes of one geometry side by side.

## Why

Templates print well with only the photos given, in a panel 200 to 330 units wide, and the benchmark's gains came where kit templates carried the figure. Fresh agents default to hand-built geometry that flattens; starting from a template keeps the camera, light and scale right.

## Do

- _Templates first_ (`figures kit examples` has one whole script each): they print well with only
  the photos given, in a panel 200–330 units wide. `nerf-rays` (two posed image planes, rays through
  different pixels crossing in a dotted scene box, samples kept in front of the scene photo;
  `sampleStyle: 'open'`, `sampleRoles` or `sampleColors: ['#hex', …]` for the colour + density
  panel), `mip-cone` (`mode: 'ray' | 'cone' | 'gaussians'`, one per scene; `labels: true` names o,
  d, x, ṙ, t0, t1; every mode keeps one size), `triplane` (three feature
  planes, a query point projected; `labels: { xy, xz, yz }`, `point: false`), `camera-rig`
  (cameras with view cones around the object photo, `cam1.label` anchors), `swin` (`vit: true`
  for the baseline; anchors `level1.right` … as a custom `b.patchGrid` has), `hash-grid` (`dims:
  2` takes `point: [x, y]` and turns the camera to the front; `numbers` names the vertices),
  `volume-boxes` (glass boxes holding pictures or a density, a sun, a camera rendering the last).
  `figures kit perspective` lists every option and anchor. Adjust with `options`; draw
  your own with `draw: (b) => …` (`b.plane`, `b.ray`, `b.camera`, `b.cone`, `b.gaussian`, `b.box`,
  `b.voxels`, `b.triplane`, `b.patchGrid`, `b.stack`, `b.floor`, `b.path`, `b.point`).

- _Several panels of one scene_ (a ray, a cone, Gaussians): `fig.perspectives({ x, y, w, h,
  scenes: [{ id, template, options, labels }, …], arrows })` fits one camera and one scale to all
  and lays them out in a row (or give each scene its own `x, y, w, h`); `like: '<first>'` still
  shares a drawn scene's camera. **A two-stage story is two scenes and an arrow**: Mip-NeRF's
  cone with its t0–t1 frustum, then `arrows: [{ from: 'cone', to: 'gauss', label:
  '$\\mathcal{N}$' }]` to the Gaussians along it (`figures kit examples ray-cone`), never the
  Gaussians drawn inside the cone. Name a part with a short `fig.curve` pointer from its anchor,
  never a long right-angle bracket across the panel.

- _Labels_: anchors are page points; aim math, text and arrows at `scene.anchors['ray1.s4']` or
  `scene.point([x, y, z])`, or pass `labels: [{ at, tex, side }]` (`side: 'outside'` pushes a
  label away from the scene's centre); curved arrows (`fig.curve`) from a sample to the network
  and back read as in NeRF. Never put text inside the scene. Photo paths (`src`) are relative to
  the project folder (`data/<figure>/x.png`), not to the script.

- Whole scripts, each laid out for your page with `figures kit examples <name> --figure <slug>`: `pixel-rays` (rays through two posed image planes into a scene box, then a network), `ray-cone` (a ray with samples beside a cone with its Gaussians, one camera), `triplane-render`, `multiview-rig`, `swin-vit`, `object-scene` (a lit scene with cast shadows), `volume-boxes` (glass boxes lit by a sun, rendered by a camera).
- `figures kit perspective` lists every option and anchor; adjust with `options`, or draw your own with `draw: (b) => …`.

## Don't

- Draw the Gaussians inside the cone: Mip-NeRF's two-stage story is two scenes and an arrow.
- Use a long right-angle bracket across the panel to name a part; use a short `fig.curve` pointer from its anchor.
- Mix cameras between panels that show one geometry.

## Checklist

- [ ] The closest template or example was tried first.
- [ ] Panels share a camera (`fig.perspectives`, or `like: '<first scene>'`).
- [ ] Labels aim at `scene.anchors[…]` or `scene.point([x, y, z])`.
- [ ] Each template mode shows one size (`mip-cone` keeps one size in every mode).

## Recovery

- A template option is unknown: `figures kit <template name>` prints its options and anchors.
- The scene is tiny in a tall panel: size the scene's box to the scene (a long cone or row of boxes needs a wide, short box).
