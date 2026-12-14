---
summary: Which citation keys and which numbers a draft may use, where each comes from, and how to mark the source.
when: Writing a \cite, a result number, a \todo for evidence, or reading WC-NUMBER, WC-CITE-KEY and WC-TODO-SOURCE findings.
triggers:
  commands: ['writing\s+bib\b', 'claim\s+list\b']
  prompt:
    [
      cite key,
      writing bib,
      source for the number,
      which number to use,
      source comment,
      todo evidence,
      where does this number come from,
      cite only keys,
      citation placeholder,
      citation keys,
      cite keys,
      recorded claim,
      todo number,
      wc-todo,
      wc-number,
      results.csv
    ]
  ko: [인용 키, 숫자 출처, 어느 숫자를 써야, 근거 표기, 수치 출처]
---

# Citations and numbers

## Why

Naive drafts invented citation keys and results. The opposite failure is as costly: in 20 drafts written with a claims-only rule, the agent left 34 `\todo`s for numbers the manuscript's own tables or `data/` already held, so the text read as missing key content. A number needs a source, and the manuscript and the project's data count as sources.

## Do

**Citations**

- Cite only keys `node H/cli.mjs writing bib` lists. Never write a key you have not seen there, not even a likely one such as `vaswani2017attention`; the harness reports it as an error (WC-CITE-KEY).
- When a source is needed but unknown, write `\cite{TODO:what-it-must-show}`. The lint lists every placeholder (WC-CITE-TODO). With no `.bib` or `.bbl` the keys cannot be checked (WC-BIB-MISSING); point the catalog at the bibliography.
- Introductions cite about 1.8 times per 100 words, related work about 4.5 (WC-CITE-DENSITY). Finding a source and verifying its BibTeX is the work of `aster-literature`.

**Result numbers.** Take each one from the first of these that has it, and write none that none has:

1. a recorded claim tied to a Run (`node H/cli.mjs claim list`);
2. the manuscript itself: a table, a figure caption, or another section's text;
3. a data file in the project (`data/`, a results CSV, JSON or Markdown table).

Copy it as printed there: same value and rounding, same condition (model, dataset, setting). Use sources 2 and 3 directly.

- Name the source in a LaTeX comment inside the paragraph (`% source: tab:main, LLaMA-7B row` or `% source: data/results.csv`) and, outside the abstract, point the reader to the table or figure (`\cref{tab:main}`).
- A number taken from a Run goes through `claim add` right after you write it, and `claim scan [--file <tex>]` runs before you hand off. The harness reads the value from the Run's metrics, so leave out `--value`; if it refuses a mismatch, fix the paper, not the claim.
- In the hand-off, suggest recording numbers taken from the manuscript or data as claims once a Run backs them. Never hold a number back for want of a claim.
- Write `\todo{evidence: ...}` only when none of the three sources has it. `writing check` flags a `\todo` whose number it finds in the manuscript or the data (WC-TODO-SOURCE) and says where.
- A configuration value that is not a result is waived on its line: `% writing-check: allow WC-NUMBER batch size, not a result`. A waiver without a reason is itself a warning (WX-WAIVER).

**What WC-NUMBER means.** A result-like number that no claim, manuscript table or data file states is an error in the abstract, introduction and experiments when the project has a claims ledger, a warning elsewhere. A number a table or data file does state is a note until its `% source:` comment is added. A float with many unbacked numbers gets one warning.

**Verification commands**

- `claim audit [--id <claim>]` exits 1 on `mismatch` or `missing-evidence`.
- `claim scan` lists result-like numbers no claim backs.
- `verify --paper` reads records only and scans the whole manuscript heuristically. Read its `verdict`: exit 0 and `checks_clear` are not proof that the research is verified, and a `blocked` verdict exits 1.

## Do not

- Cite a key that `writing bib` did not print, or credit a paper from memory.
- Round, rescale or re-condition a number when copying it; a different rounding is a different claim.
- Put a `\todo` where a manuscript table, caption or `data/` file already states the number.
- Point to a table from the abstract with `\ref`; name the source in a comment instead.

## Checklist

- [ ] Every `\cite` key appears in the `writing bib` output, or is a `TODO:` placeholder listed in the hand-off.
- [ ] Every result number has a recorded claim, a `% source:` comment, or a waiver with a reason.
- [ ] `claim audit` and `claim scan` ran after the last edit; findings are fixed or listed.
- [ ] No `\todo{evidence: ...}` remains for a number the manuscript or `data/` holds.

## Recovery

WC-CITE-KEY on a key you wrote: replace it with a listed key or a `TODO:` placeholder. WC-TODO-SOURCE: replace the `\todo` with the number as printed there plus its `% source:` comment. `claim add` refuses a value: the Run's metric disagrees with the paper, so correct the paper. `claim audit` exits 1: fix the mismatch, or list it in the hand-off for the person; `claim refresh` is only for when the person accepts the Run's new results.
