---
summary: "Keeping the person's hand edits over script runs: the ledger, figures edits, figures edit --set, releasing an edit."
when: The figure has hand edits (figures run, check or preview list them), or you want to change something the person moved or relabelled.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+edits?\b
  paths:
    - '**/*.edits.json'
    - '**/.aster/figures/src/*.edits.json'
  prompt:
    - figures edits
    - figures edit
    - hand edit
    - hand edits
    - i moved
    - i edited the figure
    - i changed the figure
    - keep my edits
    - release the edit
    - person edits
    - edits ledger
  ko:
    - 손으로 고친
    - 직접 수정한
    - 내가 옮긴
    - 내가 고친
    - 수동 편집
    - 편집 유지
---

# The person's changes to a figure

Read this when `figures run`, `figures check` or `figures preview` list hand edits, or before changing anything the person may have touched on the Figures page's canvas.

## Why

The person may move, resize, relabel, recolour, lock, delete or add things on the canvas. Aster keeps those edits in a ledger and puts them back after every script run, so a rerun never undoes them. The person's edit wins wherever the script sets something else.

## Do

**The person edits the same figure.** The person may move, resize, relabel, recolour, lock, delete
or add things on the Figures page's canvas. Aster keeps those hand edits in
`<figures>/src/<slug>.edits.json` (beside the script; commit it with the figure) and puts them back
after every run of your script, so a rerun never undoes them; the person's edit wins where your
script set something else. `figures run`, `figures check` and `figures preview` list them ("'Encoder'
(enc): moved 12 right"), what your last run changed that the person had set, and edits whose
element your script no longer draws. Build on them: keep their ids, lay the rest out around them,
and do not "fix" what the person placed by hand (`figures check` reports such findings as notes).
To change something they edited, ask them first; once they agree, `figures edits --figure <slug>
--release <id>` lets your script set it again. For a few small changes without rerunning the
whole script, `figures edit --figure <slug> --set enc.dx=8 --set lbl.text=z_t` patches the scene
(a move carries the label and bound arrow ends along) and refuses what the person set by hand;
make the same change in the script too, or the next run puts the old value back.

- The ledger is `<figures>/src/<slug>.edits.json`, committed with the figure. What the last run kept or overrode is in the cache folder, not in Git.
- `figures edits --figure <slug>` lists the edits and those whose element the script no longer draws.
- `figures edit --figure <slug> --set <id>.<prop>=<value>` patches the scene directly. Properties: `x`, `y`, `dx`, `dy`, `width`, `height`, `text`, `strokeColor`, `backgroundColor`, `strokeWidth`, `strokeStyle`, `fontSize`, `locked`. It refuses what the person set by hand and says which.
- `figures edits --figure <slug> --release <id>` (or `<id>.<prop>`, several comma-separated) lets the script set it again, only after the person agreed.

## Don't

- "Fix" a placement the person made by hand; `figures check` reports such findings as notes, not errors.
- Change the ids of elements the person edited: the ledger follows ids.
- Patch with `figures edit` and leave the script unchanged: the next run restores the old value.
- Release an edit without asking.

## Checklist

- [ ] The list of edits was read before the script changed.
- [ ] Ids that carry edits are kept; the rest is laid out around them.
- [ ] Any change to an edited element was agreed first.
- [ ] A `figures edit` change is mirrored in the script.

## Recovery

- "an edit whose element your script no longer draws": add the element back with the same id, or tell the person it is gone and ask whether to release it.
- A run overrode something the person had set: read the kept list in the run's output, restore the person's value, and report it.
- `figures edit` refuses: the property is the person's; ask, then `--release`.
