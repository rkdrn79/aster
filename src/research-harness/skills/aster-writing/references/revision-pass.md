---
summary: 'Tighten a selection, then check consistency of terms, notation, numbers, tense and rhythm across the paper.'
when: 'Tightening or polishing existing text, or running a whole-paper consistency pass before a hand-off or submission.'
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+writing\s+outline\b']
  prompt:
    [
      tighten,
      tightening,
      shorten this,
      cut this passage,
      make it more concise,
      consistency pass,
      terminology consistent,
      notation consistent,
      global pass,
      polish the draft,
      10-20% shorter,
      padded,
      reads like a template,
      keep my voice,
      writing outline,
      merge the paragraphs
    ]
  ko: [줄여, 줄여줘, 다듬어, 퇴고, 일관성, 표기 통일, 용어 통일]
---

<!-- Two-pass refinement and the LaTeX error list adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. The tightening steps and lint mapping are Aster's own. -->

# Revision pass

## Why

Padding is what judges flag most in drafts written into real papers: results paragraphs ran 1.8 times and abstracts 1.4 times the published length. Revisions also drift. A rewritten paragraph renames the coined term, rounds a number differently, or uses a symbol the method defined with another meaning. A model judge that prefers your longer, more explicit text is not evidence that it is better.

## Do

**A. Tightening a selection**

1. Edit only the selected passage. Run `node H/cli.mjs writing check --file <tex>` and list the findings that fall inside it; `node H/cli.mjs writing outline --file <tex> [--section S]` shows each paragraph's guessed role with its first and last sentence.
2. Write each paragraph's job in five words. Split or merge a paragraph that has none or two. Merge a single-sentence paragraph into the paragraph whose job it serves.
3. Delete restating last sentences and announcements ("Overall, ...", "This design ensures ...").
4. Replace adjectives and boosters with the number or the evidence. Scope superlatives. Hedge mechanisms ("we attribute", "this suggests") and state measurements flatly.
5. Replace code names with symbols or plain operations; move defaults to the appendix.
6. Vary rhythm: split sentences over 60 words (WS-SENT-LONG), merge runs of equal-length sentences (WS-MONOTONE), keep one short sentence for the key claim.
7. Use active voice and "we"; present tense for the method and its claims, past tense only for procedures already completed (WP-PASSIVE, WP-WE, WP-TENSE).
8. Aim 10 to 20% shorter without losing a claim, number, citation or label. Report what was cut, what moved, and what needs the person's evidence.

**B. Whole-paper pass.** Do it after each section is written and tightened, with every section in view. Make minimal, targeted edits; do not rewrite from scratch.

9. **Redundancy and promises.** The same point made in two sections: keep one. A promise a section makes ("we ablate this in \cref{sec:ablation}") that another section does not keep: add the result or drop the promise.
10. **Terminology.** The coined `TERM` appears verbatim in the abstract, introduction, method, experiments and conclusion. List synonyms that drifted ("anchor tokens", "sink tokens", "initial tokens") and pick one.
11. **Notation.** Every symbol is defined where it first appears ("Let ... denote", or a `where` clause after the equation). One symbol has one meaning, and one meaning has one symbol; the baseline uses the same notation as the method. Define only what is used again. WN-UNDEFINED lists the symbols used before definition; symbols readers already know go in `notationKnown` in `.aster/writing.json`.
12. **Numbers.** A figure in the abstract, introduction, tables, captions and conclusion is identical in value, rounding and condition. Run `node H/cli.mjs claim audit`, `node H/cli.mjs claim scan --file <tex>` and `node H/cli.mjs verify --paper --json`; correct the paper to the recorded value.
13. **Generic and template phrases.** Rewrite what WL-TEMPLATE, WL-TIERA and WL-SIGNPOST flag ("In this paper, we propose a novel ...", "It is worth noting") with this paper's specifics. Cut connective openers (WL-CONNECTIVE): the turn ("However") and the bridge ("Based on this analysis, we introduce") carry the logic; chains of "Furthermore" do not. Remove paragraph endings that restate the opening (WP-RESTATE).
14. **LaTeX hygiene after every edit**: `$` signs balanced, every `\ref` matches a `\label`, every `\cite` key is in the bibliography, every `\begin` has its `\end`, no duplicate labels, no stray HTML or markdown in the source, underscores escaped outside math.

**C. Keep the person's voice.** Change the minimum. Keep every number, citation and label unless asked, and say what moved and why. Show the change with `git diff` (or `latexdiff` if installed).

## Do not

- Rewrite a section from scratch when a few sentences are wrong.
- Cut a claim, number, citation or label to hit the length target; report it instead.
- Trade a measured number for a vaguer word, or a hedge for a measurement.
- Add facts, citations or comparisons no source holds while "improving" a sentence.
- Treat the longer draft as the better one, or a judge's preference for it as proof.

## Checklist

- [ ] Only the selected passage changed (`git diff` shows nothing outside it), and it is 10 to 20% shorter.
- [ ] Every number, `\cite` key and `\label` that was there still is, unless the person asked otherwise.
- [ ] The coined `TERM` is identical across sections, and no symbol is used before it is defined.
- [ ] `claim audit` exits 0 and `claim scan` is clean or listed in the hand-off.
- [ ] `writing check` counts after the pass are no worse than before; each remaining finding is fixed, waived with a reason (`% writing-check: allow CODE <reason>`), or reported.

## Recovery

- The pass raised the error count: revert the paragraph with `git checkout -p` or `git diff` to see what changed, then redo it with a smaller edit.
- A number or citation went missing: restore it from `git diff` and report it.
- A finding is wrong for this paragraph: waive that line with a reason. A waiver without one raises WX-WAIVER.
- The text is still over its budget: report the remaining excess and propose what the person could cut, rather than deleting evidence.
