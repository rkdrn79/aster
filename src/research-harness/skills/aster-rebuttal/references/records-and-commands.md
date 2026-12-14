---
summary: Rebuttal files on disk and every rebuttal command with its flags; read before writing a record.
when: You are about to create, read or change a rebuttal record and need the exact file, field or command.
triggers:
  commands:
    - rebuttal\s+(?:new|list|show|add-review|history|proposals)\b
  paths:
    - '**/.aster/rebuttal/**'
    - '**/research/rebuttal/**'
  prompt:
    - rebuttal command
    - rebuttal files
    - rebuttal.json
    - points.json
    - clusters.json
    - add a review
    - new rebuttal
    - reviewer limits
    - reply limit
    - reviewer text
    - command adds a review
  ko:
    - 반박 파일
    - 리뷰 붙여넣기
    - 새 반박
    - 리뷰 추가
    - 글자 수 제한
---

# Rebuttal records and commands

## Why

Aster shows each rebuttal change on the page the moment it is saved, and it keeps versions, offsets and hashes beside every record. A hand edit skips those, so the page and the files disagree. Every write goes through `rebuttal` commands; the files below are for reading.

## Do

A rebuttal lives in `.aster/rebuttal/<slug>/` (`research/rebuttal/` in older projects). `--rebuttal <slug>` may be left out when the project has one rebuttal.

- `rebuttal.json`: name, venue, OpenReview forum, limits (`replyChars` default 5000, `generalChars`, `pdfPages`), reviewers `R1`... with label, rating, confidence and opening, the general response intro and closing, `agentEdits` (`apply` default, or `ask`)
- `reviews/R1.md`: one reviewer's text as pasted or imported
- `points.json`: atomic points: `id` (`R1-W2` weakness, `R1-Q1` question, `R1-M1` minor, numbered in review order), `kind`, `type`, `summary`, `quote` copied verbatim from the review
- `clusters.json`: one answer each: `id` (`C1`), `title`, `points`, `action` (`experiment` new run, `text` paper change, `clarify` reply only), `plan`, `status` (`todo`, `drafting`, `done`), `experiment` (catalog slug), `manuscript` (`file`, `line`, `anchor`), `response` (Markdown draft), `general`
- `promises.json`: what the rebuttal promises for the final version: `P1`, `text`, `clusters`, `done`
- `responses/`: assembled output: `reviewer-R1.md` (`reviewer-R1-round-2.md` for a later round), `general.md`, `rebuttal.tex`
- `followups.json`: a reviewer's later replies as rounds: `reviewer`, `round` (2, 3...), `text`, `receivedAt`
- `proposals.json`: the agent's latest text per reply: `slot` (`C3`, `opening:R1`, `general:intro`), `text`, `base`, `turn`, `request`; `applied` ones are in the reply and `base` is what Undo restores, the rest wait for the person
- `predictions.json`: a simulated reviewer's next-concern predictions (`R1-N1`, `concern`, `why`, `likelihood`, `trigger`, `preempt`, `status`)
- `paper-changes.json`: tracked manuscript changes: `E1`, `cluster`, `promise`, `file`, `find`, `replace`, `why`, `status` (`pending`, `applied`, `rejected`)
- `history/`: kept versions of each reply (`C3.json`, `opening-R1.json`)
- `regroups.json`: regroups that touched written replies (`G1`, with the affected clusters `before` and `after`, `applied`) and the `archive` of removed clusters with their replies (`A1`)
- `translations.json`: reading translations: `key`, `language`, `text`, and the `hash` of the text translated

Point `type` values: experiment-request, clarity, related-work, novelty, soundness, reproducibility, presentation, typo, other.

Commands (`node H/cli.mjs rebuttal ...`; `-` reads stdin):

```bash
new --name NAME [--slug SLUG] [--venue TEXT] [--reply-limit CHARS] [--forum OPENREVIEW-ID]
list | show
add-review --reviewer R1 --file PATH|- [--label T] [--rating T] [--confidence T] [--force]
points set --file PATH|- [--reviewer R2] [--turn ID] [--request TEXT]
points list [--reviewer R1]
clusters set --file PATH|- [--turn ID] [--request TEXT]
clusters list
response set (--cluster C1 | --opening R1 | --general intro|closing) --file PATH|- [--status todo|drafting]
response revise (same target) --file -     # JSON {"find","replace"}
followup add --reviewer R1 --file PATH|-
reviewer-context --reviewer R1 | predictions set|list --reviewer R1 [--file PATH|-]
proposals list | history (--cluster C1 | --opening R1 | --general intro|closing)
paper propose --cluster C1 --file PATH|- | paper list
promises add --text TEXT [--cluster C1]... | promises list | promises done --id P1 [--undo]
translate set --language ko --file PATH|- | translate list --language ko [--todo]
assemble [--format reviewer|general|pdf|all] [--shared reviewer|general|repeat]
```

`add-review` saves `reviews/<R>.md`; a new reviewer gets the next ID. `--turn` and `--request` are the values Aster hands the agent; pass them on `points set`, `clusters set` and `response set`.

## Do not

- Hand-edit any file above, or write a record the commands cannot produce.
- Use `--status done` on `response set`; the harness refuses it, because only the person marks a reply Ready.
- Guess a flag: `node H/cli.mjs --help` lists every command and `rebuttal show` summarizes the whole rebuttal.

## Checklist

- [ ] `rebuttal show` read before changing anything in an existing rebuttal.
- [ ] Each write used a `rebuttal` command with the `--turn` and `--request` Aster supplied.
- [ ] Limits (`replyChars`, `generalChars`) are set in `rebuttal new` or already present.

## Recovery

- A command refuses a quote: the text is not verbatim in the review; copy it again from `reviews/<R>.md`.
- A file looks wrong: fix it with the command that owns it (`points set`, `clusters set`, `response set`); never patch the JSON.
