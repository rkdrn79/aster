---
summary: Write result and ablation paragraphs from Runs and tables, with takeaway, scope, hedged cause and sourced numbers.
when: Drafting or revising results, ablations, analysis or discussion of where the method loses, or checking the numbers in them.
triggers:
  commands:
    - writing\s+(?:check|outline)\b.*--section\s+experiments\b
    - claim\s+(?:add|scan)\b
  paths:
    - '**/sections/*result*.tex'
    - '**/sections/*analysis*.tex'
    - '**/sections/*ablation*.tex'
    - '**/sections/*discussion*.tex'
  kinds:
    - results
    - analysis
    - ablation
    - ablations
    - experiments
  prompt:
    - results section
    - results paragraph
    - write the results
    - ablation results
    - ablation study results
    - ablations paragraph
    - analysis section
    - interpret the table
    - where the method loses
    - result numbers
    - main results table
    - put the numbers into the paper
    - accuracy numbers
    - wc-sweep
    - wc-aggregate
  ko:
    - 실험 결과
    - 결과 분석
    - 결과 문단
    - 어블레이션 결과
    - 어블레이션 해석
    - 어블레이션 문단
    - 표 해석
    - 결과 서술
---

# Experiments: results and analysis

## Why

In the writing bench, naive results paragraphs ran 1.78 times the published length (up to 3.0); with the guide they ran 1.09. The same guide's claims-only number rule left 34 `\todo`s for numbers that sat in the manuscript's own tables or `data/`, and judges called those drafts "missing key content". Results prose that interprets (rather than repeats the table) is what strong papers have: numbers stay in the tables, the prose says why each baseline wins or loses.

## Do

1. Read `node H/cli.mjs context`, `node H/cli.mjs claim list`, the Runs (`run show`), and the tables and `data/` files each result comes from.
2. Write one subsection per question from the confirmed `QUESTIONS` line, its heading the question or the finding. If the introduction claims a phenomenon, show it on the baseline first, before the fix.
3. Build each result as one unit of 60-100 words (published median 82): a purpose clause; "Table X shows ..." (the float as grammatical subject, 56 uses against 43 parentheticals); the takeaway with the delta and its scope; a hedged mechanism; the experiment that tests the mechanism, if there is one.
4. State measurements flatly and hedge causes ("we attribute", "this suggests"); experiments carry about 2.3 hedges per 1,000 words. A caveat gets a pointer to a controlled study, or a bound ("this does not change the conclusion because all baselines are evaluated the same way"), not softer wording of the claim.
5. Ablations say what is held fixed and end with the decision ("so we use X in all other experiments"). Every default setting traces to an ablation.
6. Discuss where the method loses or ties, with the cause. Do not report "3 of 4 games" and leave the loss to the table.
7. Captions state the takeaway when the prose has no claim; every float is interpreted somewhere.
8. Number discipline:
   - a number from a Run goes through `node H/cli.mjs claim add ...` right after you write it, and `claim scan` runs before the hand-off;
   - a number from a table or data file is copied as printed, with the same value, rounding and condition, and a `% source:` comment; outside the abstract it also points to the table (`\cref{tab:main}`);
   - `\todo{evidence: ...}` is for a number none of the three sources holds (`WC-TODO-SOURCE` flags a `\todo` whose number the manuscript or data has).
9. Words that need backing: "significant" beside a number needs a test, seeds or an interval (WL-SIGNIFICANT); a sweep ("on every task") needs a count (WC-SWEEP); an aggregate ("average improvement") needs the tasks, baseline or table (WC-AGGREGATE). The statistics themselves (tests, intervals, power) belong to `aster-analysis`.
10. Run `node H/cli.mjs writing check --file <tex> --section experiments`, fix, then score the self-critique rubric.

## Do not

- Repeat the table in prose, or exceed about 100 words on one result.
- Report a mechanism as established when no experiment tests it.
- Round, rename or rescope a number between the table and the text.
- Hold a number back for want of a claim when a table or data file states it: suggest the claim in the hand-off instead.
- Use bullet lists for results or bold run-in labels on most paragraphs.

## Good / bad

- Bad: "Our method achieves much better performance than all baselines on every benchmark."
- Good: "Table 2 shows a 3.1-point gain over the strongest baseline on 14 of 16 subtasks. We attribute the gap to ...; ablating X (Sec. 5.3) removes most of it." with `% source: tab:main`.

## Checklist

- [ ] Each question has a subsection; the baseline shows the claimed phenomenon first.
- [ ] Every result unit has a takeaway, a scope and a source; the number matches the table exactly.
- [ ] Every Run number has a claim, and `claim scan` reports none left for this file.
- [ ] Ablations name what is held fixed and end with a decision; losses are explained.
- [ ] No WC-SWEEP, WC-AGGREGATE, WL-SIGNIFICANT or WC-NUMBER finding is left unexplained.

## Recovery

- `claim add` refuses a value: the paper is wrong or the Run is; fix the text to the Run's recorded value, never the claim.
- A number has no source: leave `\todo{evidence: what is needed}` and list it.
- A result contradicts the introduction's claim: report the conflict and soften the claim, not the number.
- Over length: cut restating sentences first, then merge units that share a takeaway.
