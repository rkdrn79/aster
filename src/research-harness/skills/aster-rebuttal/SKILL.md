---
name: aster-rebuttal
description: "Answers paper reviews point by point with real results. Use when writing reviewer replies, a general response, follow-up rounds or promised paper changes (반박, 리뷰어 답변, 리버탈), or when Aster's Rebuttal agent starts. Not for editing the paper text itself (aster-writing)."
metadata:
  display-name: Aster rebuttal
  short-description: Answer reviews with points, clusters and replies
---

# Rebuttal

Follow `aster-core` too: `H` below is the harness folder it explains.

Aster's Rebuttal page and its Rebuttal agent answer reviews through `rebuttal` commands. Every change shows on the page the moment it is saved. A rebuttal lives in `.aster/rebuttal/<slug>/` (`research/rebuttal/` in older projects); `node H/cli.mjs rebuttal show` lists it, and `--rebuttal <slug>` may be left out when the project has only one.

## Rules

- Write every rebuttal file with `rebuttal` commands; never hand-edit them.
- Never invent a result: write `[TBD: ...]` and propose the Experiment that would produce it. Keep every number and citation unless asked, and never add one.
- Never edit the paper from a rebuttal request: record the change with `paper propose`; the person approves it in Aster.
- Only the person marks a reply Ready; `--status done` is refused.
- Do not launch runs or post to OpenReview unless the user asks.
- A simulated-reviewer chat runs only `rebuttal reviewer-context` and `rebuttal predictions set`.
- Pass the `--turn` and `--request` that Aster gives you to `points set`, `clusters set` and `response set`.
- Run the three gates (sources, promises, coverage) before `assemble` and before calling a reply ready.

## Route

Read a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-rebuttal --reference <topic>`.

| Situation                                       | Reference                              | Read when                                                                      |
| ----------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------ |
| Which file or command, and its flags            | `references/records-and-commands.md`   | before the first write, or when a command is refused                           |
| Reviews to points, points to clusters, regroups | `references/points-and-clusters.md`    | splitting a review, grouping concerns, merging or splitting clusters           |
| Writing, revising or translating a reply        | `references/drafting-and-edits.md`     | drafting a cluster reply, an opening or the general response, or a translation |
| Choosing how to answer a concern                | `references/response-patterns.md`      | picking a mode per point type, reviewer stance or character budget             |
| What reviewers judge                            | `references/reviewer-guidelines.md`    | deciding whether a concern is fair, accepted or pushed back                    |
| Checks before a reply is ready                  | `references/safety-gates.md`           | before `assemble`, or when the person asks if it is ready                      |
| A reviewer answered the rebuttal                | `references/followups-and-assemble.md` | adding a round, assembling replies, over the limit                             |
| A reply promises a paper change                 | `references/paper-changes.md`          | `paper propose`, promises, tracking changes to the camera-ready                |
| Chat started as a simulated reviewer            | `references/simulated-reviewers.md`    | predicting what a reviewer asks next                                           |

Read `aster-experiment-design` when a cluster needs a new experiment (`action: experiment`); read `aster-core` "Every number in the paper gets a claim" before quoting a result; read `aster-figures` when a reply needs a new or changed figure.

## Workflow

- [ ] `node H/cli.mjs rebuttal new --name NAME --venue TEXT --reply-limit CHARS` (skip if it exists), then `rebuttal add-review --reviewer R1 --file -` per review.
- [ ] `rebuttal points set --file -`: one concern per point, `quote` copied verbatim.
- [ ] `rebuttal clusters set --file -`: group points; `action` is `experiment`, `text` or `clarify`; keep IDs of unchanged clusters.
- [ ] `rebuttal response set --cluster C1 --file -` per cluster; use `[TBD: ...]` for results that do not exist.
- [ ] `rebuttal promises add --text "..." --cluster C1` as each promise is made; `rebuttal paper propose --cluster C1 --file -` for each paper change.
- [ ] Opening and general text: `response set --opening R1`, `--general intro|closing`.
- [ ] Run the three gates, then `rebuttal assemble --format all`; exit 1 means a reply is over its limit.

## Gotchas

- A quote that is not verbatim in the review is rejected; copy it from `reviews/<R>.md`.
- `points set --reviewer R2` replaces only that reviewer's points (all rounds); without it, everyone's.
- `clusters set` keeps drafts by cluster ID. New IDs for unchanged groups orphan the replies.
- `response set` and `response revise` also overwrite text the person wrote; Aster keeps the earlier text as a version with Undo. With Ask first, the text waits as a proposal instead: do not resend it.
- A reply the person is typing in is not overwritten; your text is held as a suggestion.
- `assemble` writes to `responses/`; a shared answer becomes "Please see our response to R1 (A2)" unless `--shared` says otherwise.
- When the person reads another language, save a translation in the same turn; edits mark translations outdated.

## Good / bad

Bad: "Thank you for the insightful comment. We have added experiments showing a 4.1 point gain on all benchmarks." (no Run behind it, a sweep, and a thank-you instead of an answer.)

Good: "R2-W1. The gain holds across three seeds on the main benchmark (Table 2: 71.3 vs 69.8). The 13B row is not run yet: [TBD: 13B result]; we propose the Experiment and will add it as a row in Table 2." (answer, evidence, paper change, a promise recorded with `promises add`.)

Bad: editing `paper/main.tex` to add the promised row. Good: `rebuttal paper propose --cluster C2 --file -` with the exact passage, its replacement and why; the person applies it.

## Recovery

- A command is refused: read its message, then `references/records-and-commands.md`; never patch the JSON by hand.
- Text waited as a proposal or Aster kept the person's words: say so in the chat and stop; do not resend.
- A reply is over its limit: shorten wording first, never delete a point or a hard answer.
- A gate fails: fix the source, promise or coverage gap, then rerun the gate; report what is still open.

## Do not use when

- The task is changing the manuscript's own text or structure: use `aster-writing`.
- The task is planning or running the extra experiments a reviewer asked for: use `aster-experiment-design`, then `aster-core`.
- The task is redrawing a figure, or finding and checking papers: use `aster-figures`, or `aster-literature`.
