---
summary: The check, preview and critique loop for a figure, what each preview message means, and publishing to the paper.
when: After every edit of a figure, and whenever figures preview prints a warning, a failure or "not connected".
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+(?:preview|check|show|critique|publish|list)\b
  paths:
    - '**/.aster/figures/*.excalidraw'
    - '**/research/figures/*.excalidraw'
  prompt:
    - figures preview
    - preview failed
    - preview_failed
    - preview_unavailable
    - preview_timeout
    - figures check
    - check the figure
    - critique the figure
    - publish the figure
    - figures publish
    - preview is blank
    - print-size png
    - lint finding
  ko:
    - 미리보기
    - 프리뷰
    - 그림 검사
    - 피규어 체크
    - 린트 경고
    - 논문에 넣어
    - 그림 확인
    - 렌더가 안
---

# Check, preview and critique

Read this after every edit of a figure, and whenever `figures preview` prints something other than a PNG path.

## Why

Aster on the person's computer renders the SVG, PDF and PNG in the background; the agent never writes them. The loop makes the agent judge what the figure shows, not what the script meant to draw.

## Do

1. Run the script (`figures run --figure <slug>`), then `figures check --figure <slug>`. Fix every ERROR; fix each warning or explain it in the reply. A plot uses `figures plot run`, `figures plot check`, `figures plot preview`.
2. `figures preview --figure <slug>`. Open the PNG, the print-size PNG and, when printed, the PNG with lint findings boxed in red.
3. After the first render run `figures critique --figure <slug>` and make its cuts before any polishing.
4. Stop after three rounds and say what still differs.

**Look at what you drew.** After every edit run `figures check` and fix each ERROR, then
`figures preview` (it says when and from which scene hash its PNG was rendered), open the PNG
(and the copy with each lint finding boxed in red, when it prints one) and judge it: is the idea clear in five seconds; is the data shown, not named; is the whole
objective there; one hero; colours by meaning; no empty boxes or regions; labels clear of arrows and
heads; would a reviewer call it a generic flowchart? After the first render run `figures critique`:
it prints the focus and whether it leads, each colour with its meaning, what is said twice, the
size and spacing spread and the box styles and text sizes, then the cuts; make the cuts (drop the
repeats, quiet what competes, merge styles) before any polishing. Before you finish, open the print-size PNG
it also prints (150 dpi, the figure's width on paper) and check every label is still easy to
read. Fix and repeat, at most three rounds. When `preview` times out while Aster is connected, it
is almost always still rendering: run it again with the longer `--wait` it names, and only if that
times out too, go on from `figures check` and say so in your reply. When it says Aster is not
connected, do not wait longer: go on from `figures check` and say the preview appears once Aster is
running and connected. When it prints a WARNING that the PNG is
blank, the scene has something Aster cannot draw: fix that before judging anything.

The preview PNG is a 216 dpi check image of exactly what the PDF shows. A soft PNG is not a defect: the paper receives the vector PDF.

## What a preview message means

Since release v2 a preview renders whichever Aster window exists (no Figures page needs to be open), and an older preview is marked as showing an earlier version when Aster is offline.

- **`preview_failed`**: Aster says why it could not draw this version (a blank drawing, a file too large to move, a host that did not answer). When it marks the failure retryable (a busy host, a dropped link), run `figures preview` once more. Otherwise run `figures check` and `figures show`, fix the scene (any change to the file renders it again) and preview again.
- **`preview_timeout`**: Aster is connected and still rendering. Run it again with the longer `--wait` it names (180 s or more). If that times out too, go on from `figures check` and say the preview did not arrive.
- **`preview_unavailable`**: Aster has not stamped this project in the last 75 s, so it is not running or not connected to this host. The request is saved and Aster draws it first when it returns. Do not wait longer. An older PNG, if there is one, shows an earlier version: never judge from it. Work from `figures check`, `figures show` and `figures critique`, and say the preview appears once Aster is running and connected.
- **`NOTE … drawn on this server`**: the host drew it while the person's computer is away. Judge the PNG as usual; `figures publish` waits (`pdf_draft`) until Aster is back.
- **`WARNING … PNG is blank`** (or far smaller than the page): the scene holds something Aster cannot draw, such as an element with NaN or a huge size. `figures show`, fix the script, run, preview again.
- **Scene "does not open"**: the file is not valid JSON or not a valid scene; `figures check` says why.

## Finish: publish only when asked

**The paper receives a figure only when the person asks.** Working files stay in the record
folder, and neither you nor any script copies them next to the manuscript. When the person says
to put a figure in the paper or use it there (not when you merely finish one), run `figures publish
--figure <slug>`: it waits for Aster's render of the current scene, copies only the vector PDF to
`<manuscript folder>/figures/<slug>.pdf` (`--manuscript <tex>` picks another manuscript) and records
what it was made from, so `\includegraphics{figures/<slug>.pdf}` works as before. Later edits
never change the paper by themselves: `figures list` reports the paper copy as outdated, and
`figures publish` again updates it when the person asks. Refused with a PDF already there that this
figure did not write, `--replace` overwrites it only if the person says so; a figure beside the
manuscript needs no publishing. Do not add the `\includegraphics` line to the manuscript unless
they ask for that too.

## Don't

- Write `.svg`, `.pdf` or `.png` previews yourself, or ask the person to open the figure so it renders.
- Judge a figure from a preview that is older than the file, or from a blank one.
- Copy a figure next to the manuscript or add `\includegraphics` unasked.
- Loop past three rounds: report what remains.

## Checklist

- [ ] `figures check` shows no ERROR.
- [ ] The preview is current (its scene hash is the file's) and not blank.
- [ ] The print-size PNG was opened and every label reads.
- [ ] `figures critique` cuts were made once.
- [ ] The reply says anything left out, any warning kept on purpose, and whether the preview was missing.

## Recovery

- No preview and Aster is offline: report from `figures check`, `figures show` and `figures critique`; ask nothing of the person.
- A reference's compare or overlay PNG is printed for a recreation: go region by region and stop after four rounds.
