---
summary: 'Write the conclusion or discussion: one contribution sentence, findings, scoped implications, next steps.'
when: Writing or revising the conclusion, the discussion, or the closing paragraph of the paper.
triggers:
  commands:
    - writing\s+(?:check|outline)\b.*--section\s+conclusion\b
  paths:
    - '**/sections/*conclusion*.tex'
    - '**/*conclusion*.tex'
    - '**/sections/*discussion*.tex'
  kinds:
    - conclusion
    - conclusions
    - discussion
  prompt:
    - conclusion section
    - concluding paragraph
    - closing paragraph
    - discussion section
    - future work
    - wrap up the paper
    - final paragraph
    - wrap-up
    - closing section
    - repeats the abstract
    - last paragraph of the paper
    - sections/conclusion.tex
    - --section conclusion
  ko:
    - 결론
    - 맺음말
    - 논의 섹션
    - 향후 연구
    - 마무리 문단
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting (Step 5.8) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Conclusion

## Why

A conclusion is where drafts restate the abstract as a list, slip in a claim the experiments never tested, or end on "we leave X for future work". In the lint calibration, a contributions list that repeats earlier paragraphs fired on 67% of naive Claude introductions against 6% of the 18 published ones (WP-CONTRIB-RECAP, which checks introductions only); the same habit shows up in conclusions. The conclusion is also the last place a number can drift from its table.

## Do

1. **Open with the contribution in one sentence**, in wording different from the abstract's, using the coined `TERM` verbatim. Do not paste the abstract's sentence.
2. **State the key findings in two or three sentences of prose**, not a list. Each carries its scope ("on 14 of 16 tasks"). A number is copied from the table or the recorded claim as printed, with `% source: tab:main`.
3. **Give implications at the level of the evidence**: what the result means for the settings tested. Reaching for the whole field is a claim beyond the evidence.
4. **Name two or three concrete next steps**, each tied to a limitation or an untested regime the paper already states, so a reader can see why that step is next. "We leave X for future work" with no reason is a placeholder.
5. **Add a discussion only when it earns space.** A discussion holds broader implications, links to neighbouring subfields, an honest account of when the method does and does not work, and deployment notes. Mark interpretation as hedged; keep measurements flat. Short venues merge the two sections.
6. **Fit the page.** Half a page to one page in a two-column template, or the slot the template leaves. Present tense for the claims, past tense only for procedures already completed.
7. **Check it**:
   - `node H/cli.mjs writing check --file <tex> --section conclusion` (the harness reads discussion, limitation and future-work sections under that value too)
   - `node H/cli.mjs claim audit` and `node H/cli.mjs claim scan --file <tex>`, so every number still matches a recorded claim or a named source.

## Do not

- Introduce a result, dataset, baseline, citation or claim the body has not already shown. If it is new, it belongs in the experiments or it goes.
- Walk the paper as a map ("Section 2 reviews ...") or restate the contribution list.
- Coin a new term, or swap a synonym for the coined `TERM`.
- Use a bold label per paragraph, a bullet list, boosters ("paves the way", "significantly") or claims stronger than the abstract's.
- End on a sentence that restates the paragraph's own topic sentence.

## Good / bad

Bad: "In this paper, we proposed a novel framework that achieves state-of-the-art results and paves the way for future research."

Good: "Attention sinks explain why windowed attention fails once the first tokens leave the cache, and keeping four of them recovers stable perplexity on the four model families we tested (\cref{tab:main}). We have not tested models trained with a different position encoding, which is the first thing the limitations section leaves open."

## Checklist

- [ ] The first sentence names the contribution and uses the coined `TERM`, in words not copied from the abstract.
- [ ] Every number equals its table cell and has a `% source:` comment or a recorded claim; `claim audit` exits 0.
- [ ] Each next step points back to a named limitation or untested regime.
- [ ] No result, citation or term appears here that the body does not already hold.
- [ ] `writing check --section conclusion` reports no WL-TEMPLATE ("in conclusion,"), WP-RESTATE or WL-BOOSTER.

## Recovery

- A number here is not in the body: it is a new result. Ask the person whether it belongs in the experiments; until then remove it from the conclusion.
- `claim audit` reports a `mismatch`: correct the paper to the recorded value. Do not edit the claim.
- No limitations section exists to tie next steps to: take them from the experiments' open questions and tell the person which ones you chose.
- The conclusion cannot be written without repeating the abstract: the findings are probably too thin. Report that rather than padding.
