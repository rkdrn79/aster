---
summary: 'The scene format and the request modes: generate in an area, recreate from a reference, selection, sketch.'
when: A request names an area frame, a reference image to recreate, selected element ids, or a sketch image.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:reference|check\s+--area)\b
  paths:
    - '**/figures/references/*'
    - '**/*.regions.json'
  prompt:
    - generate in area
    - recreate from a reference
    - recreate this figure
    - from a reference image
    - from my sketch
    - selected elements
    - clean up this figure
  ko:
    - 영역 안에 그려
    - 레퍼런스에서 다시 그려
    - 이미지로 다시 그려
    - 선택한 요소
    - 선택 영역
---

# Areas, recreations, selections and sketches

Read this when a request names an area, a reference image, a selection or a sketch.

## Why

These requests change part of a scene or follow an image; a few rules keep the rest of the figure intact.

## Do

- **Elements.** Every element has `id`, `type` (`rectangle`, `ellipse`, `diamond`, `arrow`,
  `line`, `text`, `frame`, `image`), `x`, `y`, `width`, `height`, `angle` 0, `strokeColor`,
  `backgroundColor`, `fillStyle` "solid", `strokeWidth` 2, `strokeStyle`, `roughness` 0,
  `opacity` 100, `groupIds`, `frameId`, `roundness` (`{"type":3,"value":4}` or null), `seed`,
  `version`, `versionNonce`, `isDeleted` false, `boundElements`, `updated`, `link` null, `locked`
  false. Text adds `text`, `originalText`, `fontSize`, `fontFamily` 20 (the paper look's Latin
  Modern Roman; 21 TeX Gyre Termes; 9 Liberation Sans in a preset's own look; no bold or italic),
  `textAlign`, `verticalAlign`,
  `containerId`, `autoResize` true, `lineHeight` 1.25. A label in a box is text with
  `containerId` = the box, listed in its `boundElements`. An arrow's `points` are relative to its
  `x`/`y` start; `startBinding` / `endBinding` are `{"elementId","focus","gap"}` and each bound box
  lists the arrow.

- **Generate in area.** A request names an area: a `frame` whose `customData.asterArea.prompt`
  holds the request, with its id, bounds and the shapes just outside it. Replace only its
  contents: delete the elements whose `frameId` is the area id (and text bound to them), then add
  new ones with `"frameId": "<area id>"`, each inside x..x+width and y..y+height. Outside it you
  may only add arrows with `"frameId": null` that connect an element inside to a listed neighbour,
  and add those arrow ids to the neighbour's `boundElements`; change nothing else outside, and
  never move, resize or delete the frame. Area names do not print: draw a title text if the block
  needs one. Run `figures check --area <id>`.

- **Recreate from a reference.** A request names a reference image under
  `figures/references/` (kept out of Git); the page records it, so `figures check` keeps the
  reference's colours instead of the style rules. `figures reference` prints its scale and colour
  regions in scene units: build from those numbers with `exact` sizes and `gap` 0 to 1.
  `fig.setPage({ matchReference: true })` gives the page its shape. Photos are `await fig.photo({
  id, x, y, w, h, crop: { x, y, width, height } })` with the crop in reference pixels; a crop
  copies whatever crosses it, so cut it to the photo alone. Excalidraw has no bold, italic, serif
  or dash-dot: regular text at the reference's size, a heavier `strokeWidth`, `dashed`. `figures
  preview` also prints a compare PNG (reference beside preview) and an overlay (preview over a
  faded reference): open the compare PNG, go region by region, fix, and stop after four rounds
  saying what still differs.

- **Selection and sketches.** A request about a selection lists element ids: change only those,
  adding connecting elements next to them when asked. A sketch arrives as an image path: open it,
  keep its arrangement, tidy the alignment, use the manuscript's terms for labels, and redraw it in
  the same place (`figures show` gives the image's units per pixel). Then delete the image element
  and its entry in `files`.

One box with its label and an outgoing arrow inside an area (the elements, in file order):

<!-- prettier-ignore -->
```json
[
  {"id":"area-1","type":"frame","name":"Encoder","x":40,"y":40,"width":240,"height":120,"angle":0,"strokeColor":"#bbb","backgroundColor":"transparent","fillStyle":"solid","strokeWidth":1,"strokeStyle":"solid","roughness":0,"opacity":100,"groupIds":[],"frameId":null,"roundness":null,"seed":1,"version":1,"versionNonce":1,"isDeleted":false,"boundElements":null,"updated":1,"link":null,"locked":false,"customData":{"asterArea":{"prompt":"an encoder block"}}},
  {"id":"enc-box","type":"rectangle","x":60,"y":70,"width":120,"height":56,"angle":0,"strokeColor":"transparent","backgroundColor":"#e8e8e8","fillStyle":"solid","strokeWidth":2,"strokeStyle":"solid","roughness":0,"opacity":100,"groupIds":[],"frameId":"area-1","roundness":{"type":3,"value":4},"seed":2,"version":1,"versionNonce":2,"isDeleted":false,"boundElements":[{"type":"text","id":"enc-label"},{"type":"arrow","id":"enc-out"}],"updated":1,"link":null,"locked":false},
  {"id":"enc-label","type":"text","x":91.1,"y":88,"width":57.8,"height":20,"angle":0,"strokeColor":"#1e1e1e","backgroundColor":"transparent","fillStyle":"solid","strokeWidth":1,"strokeStyle":"solid","roughness":0,"opacity":100,"groupIds":[],"frameId":"area-1","roundness":null,"seed":3,"version":1,"versionNonce":3,"isDeleted":false,"boundElements":null,"updated":1,"link":null,"locked":false,"text":"encoder","originalText":"encoder","fontSize":16,"fontFamily":9,"textAlign":"center","verticalAlign":"middle","containerId":"enc-box","autoResize":true,"lineHeight":1.25},
  {"id":"enc-out","type":"arrow","x":184,"y":98,"width":80,"height":0,"angle":0,"strokeColor":"#585858","backgroundColor":"transparent","fillStyle":"solid","strokeWidth":2,"strokeStyle":"solid","roughness":0,"opacity":100,"groupIds":[],"frameId":"area-1","roundness":null,"seed":4,"version":1,"versionNonce":4,"isDeleted":false,"boundElements":null,"updated":1,"link":null,"locked":false,"points":[[0,0],[60,0],[80,0]],"lastCommittedPoint":null,"startBinding":{"elementId":"enc-box","focus":0,"gap":4},"endBinding":null,"startArrowhead":null,"endArrowhead":"triangle","elbowed":false}
]
```

## Don't

- Move, resize or delete the area frame, or change anything outside it except connecting arrows.
- Paste the reference as one image: recreate with editable shapes, keeping its colours as hex.

## Checklist

- [ ] `figures check --area <id>` passes.
- [ ] Kept ids unchanged; new ids unique.
- [ ] A recreation is compared region by region, at most four rounds; the reply says what still differs.

## Recovery

- The scene does not open: `figures check` names why; write the whole file back as valid JSON.
- Colours flagged in a recreation: the page records the reference, so the style rules yield; `figures reference` prints its regions.
