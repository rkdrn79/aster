---
summary: Turn an accepted blind submission into the camera-ready and arXiv versions, keeping every claim and promise intact.
when: The paper was accepted, the person asks for the camera-ready, de-anonymizing, the arXiv version or a code release.
triggers:
  commands: ['\brebuttal\s+(?:paper|promises)\b', '\bclaim\s+refresh\b']
  paths: ['**/camera*ready*', '**/camera-ready*', '**/arxiv*/**', '**/*.bbl']
  kinds: [camera-ready, arxiv]
  prompt:
    [
      camera ready,
      camera-ready,
      accepted paper,
      final version,
      de-anonymize,
      add author names,
      acknowledgments,
      arxiv upload,
      post to arxiv,
      preprint,
      code release,
      release the code,
      meta-review changes,
      final pdf,
      author list,
      affiliations,
      acknowledgements,
      source to arxiv,
      arxiv source
    ]
  ko: [카메라레디, 카메라 레디, 최종본, 채택, 저자 정보 추가, 감사의 글, 아카이브 업로드, 코드 공개]
---

<!-- Adapted for Aster from NousResearch/hermes-agent research-paper-writing camera-ready, arXiv and code packaging steps @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors) and KalarisLabs/research-agent-skills arxiv-submission @b9181460 (MIT, (c) 2026 Kalaris Labs); rewritten for Aster. -->

# Camera-ready

## Why

After acceptance the paper changes in small ways that touch many places: names return, promises made in the rebuttal come due, numbers move. Each edit can break a claim that was verified, or leak into a public arXiv source that stays public forever.

## Do

1. **Collect the obligations first**: the meta-review's mandatory changes, the venue's camera-ready instructions (page limit, template mode, copyright text, extra sections), and the rebuttal's promises: `node H/cli.mjs rebuttal promises list` and `rebuttal paper list` (pending changes). Write them as a checklist for the person.
2. **Switch the template to its camera-ready mode** (for example an `\anon` to `\camera` option) from the official template for this year; never carry preamble lines between templates. The limit can differ from submission (often one more page).
3. **De-anonymize**: authors, affiliations, emails; add the acknowledgements and funding; replace anonymous placeholders and the anonymous code link with the public one; update self-citations back to first person only if the person wants it.
4. **Land the promised changes** one at a time (the person approves each `rebuttal paper propose` in Aster; do not edit the manuscript for the rebuttal on your own). Marking a promise done (`rebuttal promises done --id P1`) is the person's call; report what is applied.
5. **Re-verify the numbers.** Any result that changed since submission gets `claim refresh --id <claim>` only when the person accepts the new Run values; then `claim audit`, `claim scan` and `verify --paper --json`. Check that the abstract, introduction and tables still agree.
6. **Re-run the writing and compile checks**: `writing check` on the whole manuscript, a clean build (see the aster-writing Route table for build errors), and a read of the final PDF for `?` citations and overfull boxes.
7. **arXiv, when the person wants it** (follow the venue's preprint policy; some bar it until a date):
   - build clean from a fresh folder; upload the compiled `.bbl` named like the main file (plain BibTeX `.bbl` files are safest) and keep paths case-consistent;
   - strip comments and private files (reviews, response letters, drafts, `TODO` lines): the source is public forever;
   - put `\pdfoutput=1` in the first lines; check the PDF in arXiv's preview, since its TeX Live may differ;
   - metadata: plain-text title and abstract without `\cite`; primary category plus at most two cross-lists; Comments such as "accepted at <venue>"; choose the licence deliberately, it cannot be tightened later;
   - a later version after acceptance carries the camera-ready text; never post changes that answer reviews while the paper is under review.
8. **Release the code with the paper** when the person decides to: runs from a clean clone, pinned dependencies, no absolute paths or credentials, a README with setup, one command per main table and the citation, a licence file; results regenerate through the harness, not by hand. State availability in the paper.
9. **Hand off** with what changed since submission, what still needs the person (copyright forms, venue portal upload, supplementary files), and a `Not checked:` list.

## Do not

- Edit numbers by hand to match a new Run; record the Run and let the claim read the value.
- Leave `% source:`, `\todo`, reviewer or draft comments in the source that goes to arXiv or the publisher.
- Mark promises done, accept findings or dismiss them on the person's behalf.

## Checklist

- [ ] Mandatory changes, venue instructions and rebuttal promises are listed with their status.
- [ ] Names, affiliations, acknowledgements and public links are in; no "Anonymous" placeholder remains.
- [ ] `claim audit`, `claim scan` and `verify --paper` ran after the last edit.
- [ ] The final PDF builds clean and fits the camera-ready page limit.
- [ ] arXiv source (if any) has no comments, private files or missing `.bbl`.

## Recovery

- A promised change no longer fits the page limit: move supporting detail to the appendix and say so in the hand-off; do not drop the promise silently.
- A claim now mismatches its Run: stop, show both values, and let the person decide between fixing the paper and refreshing the claim.
- arXiv rejects the source: read its processing log for the first error, fix case or `.bbl` problems, and rebuild from a fresh folder.
