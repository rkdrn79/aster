---
summary: 'Careful drawing and the art director rounds: sketches, review requests, recording fixes, and what to do offline.'
when: The request turns careful drawing on, or the agent runs figures careful, or an art director review is asked for.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+careful\b
  paths:
    - '**/.careful/**'
  prompt:
    - careful drawing
    - careful mode
    - art director
    - art-director
    - art director review
    - figures careful
    - sketch compositions
    - ship or revise
    - review round
  ko:
    - 아트 디렉터
    - 아트디렉터
    - 꼼꼼히 그리
    - 신중하게 그리
    - 스케치 비교
    - 리뷰 라운드
    - 그림 리뷰
---

# Careful drawing and the art director

Read this when careful drawing is on, or when you ask for an art director review (`figures careful --review`). It no longer needs the Figures page.

## Why

A figure judged by the agent that drew it keeps its blind spots. A separate art director chat compares the print-size render with the rubric and returns measurable fixes. In the benchmark, sketching 3 to 4 compositions and then 5 to 6 review rounds scored best (6.0 against 5.2 for one-shot drawing); the art director's scores plateau after 3 to 4 rounds, so the default is 3.

## Do

1. `figures careful --figure <slug> --start --rounds N` (1 to 10, default 3) makes `.careful/<slug>/s1..s4.excalidraw`. Draw 3 to 4 compositions that differ in layout, not detail, record them with `--sketches "s1: … | s2: …"`, and pick with `--chose s<k> --why "…"`. When the person picks, stop until they choose in the panel.
2. Draw the chosen one in full, run the check and preview loop, then `figures careful --figure <slug> --review`.
3. `--review` prints the art director's address and a request file. Send it with `aster orchestration send --to <address> --type question --subject "<subject>" --body "$(cat <file>)" --json`, then `aster orchestration check --wait --timeout-ms 600000 --json`.
4. Record the reply with `--round <k> --fixes "<its reply>"` (SHIP or REVISE first; at most 12 fixes are kept). Make every fix, preview, then review the next round. Stop at round N or SHIP, then `--done "<what changed>"`.

Careful drawing (only when its switch is on; the request says so and gives N): first sketch 3–4 compositions that differ in layout, not in detail (each a different arrangement or story axis; rough boxes, arrows and one-word labels) as copies of the figure in `.careful/<slug>/s1.excalidraw` to `s4.excalidraw` beside it (`figures careful --figure <slug> --start --rounds N` makes the folder), record them with `figures careful --figure <slug> --sketches "s1: … | s2: …"` and pick one with `figures careful --figure <slug> --chose s<k> --why "…"`; when the person picks, stop after the sketches until they choose one in the panel. Then draw it in full and run N art director rounds: preview, then `figures careful --figure <slug> --review` prints the separate art director's address and the request to send (`aster orchestration send`, then `aster orchestration check --wait`); record its reply with `figures careful --figure <slug> --round <k> --fixes "…"`, make every fix, and go on until round N or a SHIP answer, then `figures careful --figure <slug> --done "…"`. Never review your own figure in its place; when no art director answers, say so in the chat.

Art director's review: compare the print-size render with the reference image it follows and with the rubric (the idea clear in five seconds; the concept drawn, not boxed; one story axis; one glyph family in one view; colour for one meaning; the contribution leading by size or place; each fact once; rows and columns aligned; every label legible at print size). Answer SHIP or REVISE on the first line, then at most 8 fixes, largest first, each specific and measurable: the element or region (its id or label), what is wrong as a number (a gap of 37 units against 16, text at 5.5 pt against 7 pt, three hues against two) and the target value or position. Check that last round's fixes were made; no praise, no redrawing, no file edits.

## What `--review` can answer

- **No art director yet, Aster connected:** Aster starts a separate chat in the background, with no page open. Run `--review` again in about 20 seconds; after a few tries, say so.
- **Aster not connected:** the request is saved and the art director starts when Aster is running and connected. Do not wait: carry on with other work and say the review is waiting for Aster.
- **Could not start:** it says why. Say so in the reply; once fixed, `--want-critic`, then `--review` again.
- **Chat ended or unknown address:** `--want-critic`, then `--review`.

## Don't

- Review your own figure in the art director's place, or tell the person to open the Figures page to start it.
- Skip a fix, or end a round without recording it.
- Redraw from scratch after a REVISE that lists a few fixes.

## Checklist

- [ ] Sketches differ in layout; the pick has a reason.
- [ ] Each round: preview first, then the request, then the reply recorded, then every fix made.
- [ ] Each fix cites an element id or label, a measured value and a target.
- [ ] `--done` states what changed.

## Recovery

- No answer to `aster orchestration check --wait`: run it once more, then say the review did not arrive.
- A reply without SHIP or REVISE on its first line is read as REVISE.
- `figures careful --figure <slug>` alone prints where things stand: sketches, choice, reviews, done.
