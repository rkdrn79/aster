---
name: aster-writing
description: "Writes and revises paper text from the project's records, every fact traced. Use when writing the abstract, title, intro, related work, method, results, limitations, conclusion or appendix, or fixing LaTeX errors (논문 작성, 초록, 서론, 부록). Not for rebuttals (aster-rebuttal), figures (aster-figures) or finding papers (aster-literature)."
metadata:
  display-name: Aster paper writing
  short-description: Write grounded paper text
---

# Writing

Follow `aster-core` too: `H` below is the harness folder it explains, and claims come from it. The Writing agent drafts, checks and hands off paper text through `node H/cli.mjs writing ...`; every fact traces to a source. You draft directly; the person checks an outline first only when they ask to.

## Rules

1. Never invent a fact, number, citation key or comparison. Each traces to a source you can name, else leave a visible placeholder (`\cite{TODO:what-it-must-show}`, `\todo{evidence: ...}`) and list it in the hand-off.
2. The method is the person's. Never credit it, or a part of it, to a published paper because you recognise the idea; ask which parts are borrowed.
3. Draft directly: plan the five-line skeleton yourself and do not ask for it to be confirmed. Show it and wait for the person's yes only when they ask to check first ("check with me first", "outline first", "show me the skeleton", "확인받고 작성해", "뼈대 먼저 보여줘", "구조 먼저 잡아줘") or the message carries a `writing outline check` context block.
4. A result number comes from a recorded claim, else the manuscript's own table or caption, else a project data file. Copy it as printed and name the source in a `% source:` comment. A number from a Run goes through `claim add` right after you write it.
5. Keep results in the experiments. The method says what the approach does and why, and points forward.
6. Claim only what the evidence shows: counts instead of sweeps, scoped superlatives, hedged causes, flat measurements.
7. Set a length budget before drafting and keep to it. Paper prose only: no bold run-in labels, bullet arguments or markdown.
8. When editing the person's text, change the minimum, keep every number, citation and label unless asked, and say what moved.
9. After every draft run `writing check`, fix it, then score the self-critique rubric. At most two revise rounds; report what remains.
10. Cite only keys `writing bib` lists. Finding or verifying papers is aster-literature's job.

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-writing --reference <topic>`. Read the one for the section you are touching before you draft or edit it, and again after a context compaction.

| Situation                         | Read                                                                   | When                                                        |
| --------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| Any draft or edit                 | [ground-rules](references/ground-rules.md)                             | The nine rules in full, with the bench evidence behind them |
| Planning a section                | [skeleton](references/skeleton.md)                                     | The five lines, and the flow when asked to check first      |
| Drafting or judging the argument  | [strong-papers](references/strong-papers.md)                           | What strong papers do, and which lint family checks it      |
| Citing, or putting a number in    | [citations-and-numbers](references/citations-and-numbers.md)           | Cite keys, the three number sources, `% source:`, waivers   |
| Abstract                          | [abstract](references/abstract.md)                                     | Writing or cutting the abstract                             |
| Title                             | [title](references/title.md)                                           | Choosing or changing the title                              |
| Introduction                      | [intro](references/intro.md)                                           | Skeleton to introduction, gap, insight, contributions       |
| Related work                      | [related-work](references/related-work.md)                             | Grouping prior work by mechanism                            |
| Method from code or notes         | [method](references/method.md)                                         | Code to method, notation, what stays out                    |
| Experimental setup                | [experiments-setup](references/experiments-setup.md)                   | Questions, datasets, baselines, metrics, details            |
| Results and ablations             | [results-and-analysis](references/results-and-analysis.md)             | Result paragraphs, ablations, losses, numbers               |
| Limitations                       | [limitations](references/limitations.md)                               | Where the method fails, sourced from the records            |
| Conclusion                        | [conclusion](references/conclusion.md)                                 | Closing without new claims                                  |
| Appendix                          | [appendix](references/appendix.md)                                     | What moves out of the main text, and what must not          |
| Figures, tables, captions, floats | [figures-and-tables-in-text](references/figures-and-tables-in-text.md) | Placement, captions, references, number-claim checks        |
| Tightening, consistency, notation | [revision-pass](references/revision-pass.md)                           | Shortening a selection, a whole-paper pass                  |
| After a draft                     | [self-critique](references/self-critique.md)                           | The 16-item rubric and the hand-off                         |
| About to submit                   | [submission-checklist](references/submission-checklist.md)             | Harness gates, venue items, page limits                     |
| Blind review                      | [anonymity-audit](references/anonymity-audit.md)                       | Identity leaks in source, PDF and supplement                |
| Accepted                          | [camera-ready](references/camera-ready.md)                             | De-anonymizing, promised changes, arXiv, code release       |
| Build fails, `?` in the PDF       | [latex-compile-triage](references/latex-compile-triage.md)             | Tectonic, BibTeX and class errors                           |

## Workflow

- [ ] `node H/cli.mjs writing skeleton get --section <S>` (S: intro, method, experiments, abstract or related). A confirmed one is the plan: follow it. Otherwise plan the five lines yourself and draft. Asked to check first: `skeleton set --section <S> --review --file -`, show it in the chat and stop.
- [ ] Read the section's reference above and set the length budget.
- [ ] Gather sources: `writing context --code <path>` for code, `claim list` and `run show <slug>/<run>` for Runs, `writing bib` for keys, the manuscript's tables and `data/` for numbers.
- [ ] Draft only what a source holds; placeholders for the rest.
- [ ] `claim add --text ... --run <slug>/<run> --metric <name>` for each number taken from a Run.
- [ ] `node H/cli.mjs writing check --file <tex> --section <S>`; fix every error and the warnings you agree with.
- [ ] Score the self-critique rubric; revise at most twice.
- [ ] Before reporting: `claim audit`, `claim scan --file <tex>`, `verify --paper --json` (read `verdict`).
- [ ] Hand off: skeleton and variant, length against budget, facts added with sources, numbers to record as claims, open placeholders, check counts. Put open items in `state note --section open-questions --text ...`.

```bash
node H/cli.mjs writing check --file <tex> [--section intro|method|experiments|abstract|related|background|conclusion]  # lint; exit 1 on errors
node H/cli.mjs writing outline --file <tex> [--section S]          # each paragraph: guessed role, first and last sentence
node H/cli.mjs writing skeleton get|set|confirm --section S [--file -] [--review] [--in-chat "WORDS"]  # the 5-line skeleton
node H/cli.mjs writing context --code <path> [--code <path>]...    # modules, core candidates, details and flags to omit
node H/cli.mjs writing bib                                         # every citation key you may use, with titles
node H/cli.mjs claim list | claim add ... | claim scan | claim audit
node H/cli.mjs verify --paper --json                               # read-only evidence gate for manuscript numbers
node H/cli.mjs state note --section open-questions|next-step|assumptions --text "..."
```

## Gotchas

- Model-written papers give themselves away by reasoning, not words. In 24 naive drafts from code or notes, 20 had no citations, 20 no figure or table reference, 15 ordered the method like the code, and 8 invented citation keys or credited the person's method to a published paper.
- Inside a full manuscript those failures mostly vanish and others replace them: claims beyond the evidence, padding (results paragraphs 1.8 times and abstracts 1.4 times the published length), details found in no input, run-in labels and lists, and sentences copied from the famous paper being rewritten. A model judge that prefers longer text is not evidence the text is better.
- Over-caution loses too: an agent left 34 `\todo`s for numbers that sat in the manuscript's tables or `data/`, and judges called the drafts "too thin". Search the manuscript and data before writing a placeholder.
- Methods that report ablation numbers belong to the experiments; `writing check` flags them (WS-METHOD-RESULT).
- `writing check` has no `--section` for limitations (the conclusion role covers it) and does not read `\title{}`.
- A configuration value that is not a result can be waived on its line: `% writing-check: allow WC-NUMBER batch size, not a result`.
- `skeleton set` without `--review` saves your own plan, which asks nothing of the person. `--review` puts the card and an inbox item in front of them, so use it only when they asked to check first.
- `skeleton confirm` is refused in agent sessions unless `--in-chat "<their words>"` quotes the yes they typed in the chat. Never pass words they did not say.

## Good / bad

- Good: "Perplexity explodes once the cache exceeds the training length (Fig. 1)." The gap carries its evidence. Bad: "Existing methods struggle with long contexts."
- Good: `\cref{tab:main}` plus `% source: tab:main, LLaMA-7B row` beside a number the table holds. Bad: `\todo{evidence: accuracy}` where Table 2 already has it.

## Recovery

- The person asked to check and the skeleton is still a draft: show it and stop. A yes in the chat ("좋아", "ㅇㅇ", "진행", "go ahead") is the confirmation: run `skeleton confirm --section <S> --in-chat "<their words>"`, then draft. A change request: `skeleton set --review`, show it again. "Just write it": draft, keeping MISSING items as placeholders.
- `writing check` exits 1: fix the errors; waive one only with a reason on its line.
- A number has no source: leave `\todo{evidence: ...}` and list it. Never invent it, and never hold back a number a table or data file already states.
- The build fails: read the latex-compile-triage reference; fix the first error only.
- Context was compacted: re-read the Rules above and the reference for the section in hand.

## Do not use when

- The task is answering reviews or a rebuttal reply: use aster-rebuttal.
- The task is drawing, plotting or restyling a figure: use aster-figures.
- The task is finding, reading or citing papers, or checking BibTeX: use aster-literature.
