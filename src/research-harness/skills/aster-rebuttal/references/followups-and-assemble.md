---
summary: Record a reviewer's follow-up as a new round, answer only the delta, and assemble replies within the limits.
when: 'A reviewer replied to the rebuttal, or you assemble reviewer and general replies and check the character limits.'
triggers:
  commands: ['rebuttal\s+(?:followup|assemble)\b']
  paths: ['**/responses/reviewer-*.md', '**/responses/general.md', '**/responses/rebuttal.tex']
  prompt:
    [
      reviewer replied,
      second round,
      round 2,
      discussion phase,
      assemble the replies,
      character limit,
      over the limit,
      shorten the reply,
      general response,
      shared answer,
      discussion reopened,
      follow-up round
    ]
  ko:
    [후속 질문, 리뷰어 재답변, 2차 라운드, 글자 수 초과, 답변 합치기, 총괄 답변, 재질문, 다시 질문]
---

<!-- Adapted for Aster from wanshuiyin/Auto-claude-code-research-in-sleep skills/skills-codex/rebuttal (follow-up and limit rules) @676f77f0 (MIT, (c) 2026 wanshuiyin); rewritten for Aster. -->

# Follow-ups and assembly

## Why

Reviewers often answer the rebuttal. Rewriting the whole reply wastes the limited space and loses the earlier answers; a reply over the venue limit is unusable. Aster keeps each round and each limit as data, so the work is to add the delta and let `assemble` count.

## Do

**Follow-ups.** A reviewer's later reply is a new round:

```bash
node H/cli.mjs rebuttal followup add --rebuttal <slug> --reviewer R1 --file - < followup.txt
node H/cli.mjs rebuttal points set --rebuttal <slug> --reviewer R1 --file - < points.json   # includes "round": 2
```

- Points of the follow-up carry `"round": 2` and quote the follow-up text. Answers go into clusters as usual; each round assembles into its own reply (`reviewer-R1-round-2.md`).
- Link the new points to existing clusters when the same issue returns; create a cluster only for a new issue.
- Draft the delta reply only: what the reviewer newly raised, not a rewrite of round one.
- Escalate technically, not rhetorically. Concede when the reviewer is right. When the reviewer will not move and there is no new evidence, answer once and stop.
- `points set --reviewer R1` replaces that reviewer's points across rounds: send the earlier rounds' points again with the new ones.

**Assemble.**

```bash
node H/cli.mjs rebuttal assemble --rebuttal <slug> [--format reviewer|general|pdf|all] [--shared reviewer|general|repeat]
```

- Each reviewer's reply answers their points in review order as A1, A2...
- An answer an earlier reviewer already got becomes "Please see our response to R1 (A2)". `--shared general` moves it to the general response; `--shared repeat` repeats it in full.
- Output lands in `responses/` with character counts; `assemble` exits 1 when a reply is over its limit (`replyChars`, `generalChars`, `pdfPages` in `rebuttal.json`).
- When over the limit, cut in this order: redundancy, repeated friendly framing, the opener, wording. Keep the facts and never drop an answer to a critical point.

## Do not

- Rewrite round one when only the delta changed.
- Repeat a shared answer in every reviewer's reply unless the venue reads replies separately.
- Fix an over-limit reply by deleting a reviewer's concern from `points.json`.
- Assume the limit: read it from `rebuttal.json` or ask the person.

## Checklist

- [ ] The follow-up text is saved verbatim with `followup add` before points are written.
- [ ] New points use the right `round` and quote the follow-up.
- [ ] `assemble` exited 0 for every format the person needs.
- [ ] Shared answers use the `--shared` mode the person chose.

## Recovery

- `assemble` exits 1: read which reply is over and by how much, shorten following the cut order, rerun.
- Round numbers collide after a `points set`: list with `points list --reviewer R1`, resend all rounds with correct `round` values.
- The limit is unknown: stop and ask the person for the venue's character or page limit before assembling.
