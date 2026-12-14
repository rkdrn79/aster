---
summary: 'Place, caption and refer to figures and tables in the text, and tie every number in them to a claim.'
when: 'Writing a caption, pointing the text at a figure or table, fixing an unreferenced float, or recording a table number as a claim.'
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+claim\s+(?:add|add-evidence|scan|audit|refresh)\b']
  paths: ['**/figures/*.tex', '**/tables/*.tex', '**/sections/*table*.tex', '**/*caption*.tex']
  kinds: [caption, float]
  prompt:
    [
      caption,
      figure caption,
      table caption,
      refer to the figure,
      cref,
      unreferenced figure,
      unreferenced table,
      float placement,
      number in the table,
      label and ref,
      never referenced,
      table cell,
      wf-,
      claim add
    ]
  ko:
    [
      캡션,
      그림 참조,
      표 참조,
      그림 설명,
      수치 근거,
      클레임 등록,
      클레임으로,
      수치를 클레임,
      본문 숫자
    ]
---

# Figures and tables in the text

## Why

Drafts describe the method and never point at evidence: in the writing bench, 20 of 24 naive drafts had no figure or table reference, and published introductions and methods carry 2.9 float references per 1,000 words against 0.25 (Claude) and 0.13 (Codex) for naive drafts. The opposite risk is a table whose numbers match no Run, or prose that rounds a cell differently. Numbers already in the manuscript's tables are sources; Run numbers need claims.

## Do

**Placement and references**

1. **Plan Figure 1 with the gap paragraph.** 15 of 18 published introductions point to a Figure 1 that carries the argument (the failure, the phenomenon, or the paradigm comparison). If it does not exist, write `\todo{Figure: what it must show}`. Drawing it is `aster-figures` work.
2. **Refer to every float where its point is made, and interpret it** in prose or in a caption that states the takeaway. In experiments the float is the subject ("`\cref{tab:main}` shows ..."); introductions mostly use a parenthetical (float as subject against parenthetical in published papers: 56 to 43 in experiments, 3 to 12 in introductions).
3. **Use `\cref` or `\Cref`** so the word follows the label. A typed "Figure" in front of `\ref{tab:...}` is WF-REF-KIND, an error. Keep labels unique, prefix them (`fig:`, `tab:`), and put `\label` after `\caption`.
4. **Place a float at or just after its first mention, in the same section.**
5. **Write self-contained captions that state the takeaway**: what is plotted, units, the setting, what to notice. Published medians are about 56 words for introduction teasers and 30 in experiments. When the prose makes no claim about a float, the caption must.
6. **Keep the abstract free of float references** (WF-ABSTRACT-REF). Name the source in a comment: `% source: tab:main`.
7. Run `node H/cli.mjs writing check --file <tex>`: WF-NO-REFS (no float referenced in an introduction, experiments or long method), WF-UNREFERENCED (an error in a full manuscript, a warning in a fragment), WF-REF-UNDEFINED (error), WF-REF-KIND.

**Numbers in tables, captions and prose**

8. **Record each printed Run number as a claim right after writing it**:
   ```bash
   node H/cli.mjs claim add --text "<the sentence or cell>" --run <slug>/<run> --metric <name> \
     [--split S] [--select last|best|step --step N] [--direction minimize|maximize] \
     [--format fixed:N|percent:N] [--line N | --anchor 'tab:main'] [--file <tex>] [--supporting]
   ```
   Leave out `--value`: the harness reads it from `metrics.jsonl` and refuses one that disagrees. If it refuses, fix the paper, not the claim.
9. **One claim per printed number.** A table cell uses `--anchor 'tab:main'` and names the row and column in `--text`. Evidence that backs a number without being printed (the baseline behind a reported gain) takes `--supporting`, or `claim add-evidence --id <claim> --run <slug>/<run> --metric <name>` later.
10. **Match the printed rounding**: a number in prose equals its table cell, in value, rounding and condition. `--format fixed:N` or `percent:N` makes the claim read the way the paper prints it.
11. **Check before hand-off**:
    - `node H/cli.mjs claim list`
    - `node H/cli.mjs claim audit` (exit 1 on `mismatch` or `missing-evidence`)
    - `node H/cli.mjs claim scan --file <tex>` (result-like numbers no claim backs)
    - `node H/cli.mjs verify --paper --json` before presenting manuscript results (read-only, heuristic scan).
12. **Regenerate tables from the records; do not hand-type them.** Comparisons across many Runs, seed aggregation and significance belong to `aster-analysis`; plots belong to `aster-figures`.

## Do not

- Cite "the figure above" or "see the table" with no label.
- Edit a claim to match a draft, or use `claim refresh --id` unless the person accepts the Run's new results as replacing the recorded ones.
- Withhold a table number for want of a claim when the manuscript's table or a data file holds it; give it a `% source:` comment and suggest the claim.
- Point two labels at one float, or leave a float unreferenced "for later".

## Checklist

- [ ] Every figure and table has a `\cref` from prose, and no WF-REF-KIND or WF-REF-UNDEFINED remains.
- [ ] Each caption states what to notice, and Figure 1 is planned with the gap paragraph.
- [ ] Every Run number in a table, caption or prose has a claim; `claim audit` exits 0 and `claim scan` is clean or listed.
- [ ] Prose numbers equal their table cells to the printed rounding.
- [ ] The abstract points to no float and names its sources in comments.

## Recovery

- `claim add` refuses the value: the paper is wrong or the Run is wrong. Print `run show <slug>/<run>`, correct the paper, and tell the person if the Run is the odd one out.
- `claim scan` lists numbers with no Run (a table from before Aster): keep them with `% source:` and suggest claims in the hand-off.
- A float cannot be referenced where the argument needs it: move the sentence, or cut the float and tell the person.
