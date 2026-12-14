---
summary: Record promised paper changes with paper propose, track promises to done, and carry them into the camera-ready.
when: 'A reply promises a manuscript change, or you track which promised changes landed in the paper.'
triggers:
  commands: ['rebuttal\s+(?:paper|promises)\b']
  paths: ['**/promises.json', '**/paper-changes.json']
  kinds: [text, experiment]
  prompt:
    [
      promised change,
      paper change,
      propose the edit,
      revision checklist,
      camera-ready changes,
      apply the change,
      what did we promise,
      track the changes,
      add to the paper,
      we said we would add,
      is it in the paper,
      we promised
    ]
  ko: [논문 수정 제안, 약속한 수정, 수정 반영, 카메라레디 반영, 수정 체크리스트, 약속한]
---

<!-- Adapted for Aster from wanshuiyin/Auto-claude-code-research-in-sleep skills/skills-codex/rebuttal (revision plan and commitment tracking) @676f77f0 (MIT, (c) 2026 wanshuiyin); rewritten for Aster. -->

# Paper changes and promises

## Why

A rebuttal that promises "we will add X to Table 2" creates a debt. If the change is not tracked, the camera-ready omits it and the reviewer notices. Editing the manuscript straight from a rebuttal chat also bypasses the person, and the manuscript has no version here to undo to. Aster splits the work: the agent records the change and the promise, the person approves it, and Aster applies it.

## Do

**Propose, never edit.** Never edit the paper from a rebuttal request. For a concern that needs a paper change, record it with an exact passage, its replacement, why, and the promise it fulfils:

```bash
node H/cli.mjs rebuttal paper propose --rebuttal <slug> --cluster C5 --file - <<< '{"file":"paper/main.tex","find":"exact passage","replace":"new passage","why":"R2-W1 asked for the baseline","promise":"P2"}'
node H/cli.mjs rebuttal paper list --rebuttal <slug>
```

- The person approves each change in Aster (one by one, or Apply all), which applies it. Paper changes never apply on their own.
- Each change gets an ID (`E1`) and a status: `pending`, `applied` or `rejected`. `find` must be an exact passage of the current file.

**Record promises as you make them.**

```bash
node H/cli.mjs rebuttal promises add --rebuttal <slug> --text "Add the ablation on X to Table 2" --cluster C3
node H/cli.mjs rebuttal promises list --rebuttal <slug>
node H/cli.mjs rebuttal promises done --rebuttal <slug> --id P1        # add --undo to reopen
```

A promise is only made in a reply when it is already done, approved by the person for the rebuttal, or stated as future work. `promises done` is set when the change is in the manuscript, not when it is proposed.

**Track them to the end.** Keep a mapping the person can read:

- Each promise points to its clusters (`--cluster`), and each paper change to its promise (`"promise"`) and cluster. A promise with no change, or a change with no promise, is an orphan: fix one side.
- The revision checklist is `promises list` next to `paper list`: open promise, matching change, status. List it in the chat so the person can tick items.
- A promise to run an experiment points to the Experiment (`experiment` on the cluster); once a Run exists, its numbers reach the paper through the claim flow.
- For the camera-ready, the open promises are the to-do list; items intentionally left as future work stay open and are named as such.

**After changes land,** read the manuscript state: `node H/cli.mjs claim audit` and `claim scan` for numbers a change added, and `node H/cli.mjs verify --paper --json` (read the `verdict`; exit 0 is not proof). Report any mismatch rather than fixing it silently.

## Do not

- Edit `paper/*.tex` or a bibliography from a rebuttal request, even for a typo.
- Mark a promise done because a change was proposed.
- Promise what the person has not approved, or a result no Run supports.
- Reuse a `find` passage from memory; copy it from the current file.

## Checklist

- [ ] Every cluster with `action: text` has a proposed change or a stated reason it has none.
- [ ] Every promise in a reply exists in `promises list`, with its cluster.
- [ ] Every proposed change names its promise (or none is made) and its `why`.
- [ ] After approved changes landed: `claim audit` clean, `verify --paper` read, open items reported.

## Recovery

- `paper propose` cannot find the passage: the manuscript moved on; reread the file and send the exact current wording.
- A change was rejected in Aster: keep the promise open, tell the person, and either reword the reply or change the promise.
- A change landed but `claim audit` reports a mismatch: fix the paper to the Run's value, or ask the person to refresh the claim; never alter the claim to fit the text.
