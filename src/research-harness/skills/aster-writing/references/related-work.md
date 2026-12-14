---
summary: Write or revise related work as 3-6 mechanism families with real citations, each ending on how this paper relates.
when: Drafting, restructuring or checking the related-work or background section and its citations.
triggers:
  commands:
    - writing\s+(?:check|outline|skeleton\s+\w+)\b.*--section\s+(?:related|background)\b
  paths:
    - '**/sections/*related*.tex'
    - '**/sections/*background*.tex'
    - '**/*prior*work*.tex'
  kinds:
    - related
    - related-work
    - background
  prompt:
    - related work
    - related-work section
    - prior work section
    - literature section
    - group the prior work
    - families of prior methods
    - compare with prior work in text
    - differ from the prior methods
    - sections/related.tex
    - --section related
  ko:
    - 관련 연구
    - 관련연구
    - 선행 연구
    - 관련 연구 섹션
    - 관련 연구 다시
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting (Step 5.6) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Related work

## Why

Related work written from memory lists papers by year, cites keys nobody checked, and claims novelty the paper does not test. In the writing bench, naive drafts invented citation keys or credited the person's method to a published paper (8 of 24); every criticised prior family needs a real citation.

## Do

1. Group prior work into 3-6 families by mechanism, not by chronology and not paper by paper. Give each family a run-in heading (`\paragraph{Masked image encoding.}`); run-in headings are right here, where the paper already uses them for families.
2. Build each paragraph in four moves: what the family does (cited); what it achieves; its limiting assumption or mechanism; how this paper relates (what is taken, what differs).
3. Credit first, then criticise by mechanism. Every criticised family carries a citation. Credit prior work only where the person says a part is borrowed or the `.bib` they chose holds it, and say precisely what was taken and what is new.
4. Cite only keys listed by `node H/cli.mjs writing bib`. Write `\cite{TODO:what-it-must-show}` where a source is needed but unknown. Related work cites about 4.5 times per 100 words, so a long paragraph with no citation is a defect (`WC-CITE-PARAGRAPH` flags a paragraph that discusses prior work without citing it).
5. Give every sentence a verb: "X learns Y by Z [cite]", not a run of citations. Name the items or count them; "various", "several" or "a range of" with no list or count is flagged (WL-VAGUE).
6. Reuse the introduction's terms and its coined name exactly. Related work adds no new claims that the paper does not test.
7. Make novelty claims only with evidence in the paper. "To the best of our knowledge" draws a note as a hedge on a novelty claim (WL-TEMPLATE); state the difference from the nearest method instead.
8. Cite generously and precisely: reviewers often wrote the nearest papers, so the closest method gets a direct comparison, not a passing mention.
9. Finding and verifying papers belongs to `aster-literature` (`papers search`, the Library, DOI and arXiv checks). When the person wants a paper kept, ask Aster with `node H/cli.mjs library add --arxiv <id> --why "closest prior method for <claim>"`; do not download PDFs or edit the Library yourself.
10. Where the section sits (before or after the method) is the person's choice; match the manuscript.
11. Run `node H/cli.mjs writing check --file <tex> --section related`, fix, then score the self-critique rubric.

## Do not

- List citations without a verb, or write "Smith et al. [3] and Lee et al. [4] study this" as a paragraph.
- Praise or dismiss with adjectives ("limited", "suboptimal", "struggles").
- Invent a key, even a likely one ("vaswani2017attention"); never write BibTeX from memory.
- Pad with every paper you know; a family needs the papers that carry its mechanism.

## Good / bad

- Bad: "Many works address this problem [1, 2, 3]. They are limited."
- Good: "Adapter layers [1] insert small modules that run sequentially, which adds latency at small batch sizes; LoRA [2] avoids this by merging the update into the weights."

## Checklist

- [ ] 3-6 families, each with a run-in heading and a closing sentence on how this paper relates.
- [ ] Every cite key appears in `writing bib` output, or is a visible `TODO:` placeholder listed in the hand-off.
- [ ] Each family's limit is stated as a mechanism, not an adjective.
- [ ] No novelty claim lacks a pointer to the experiment or construction that shows it.
- [ ] Terms match the introduction; `writing check --section related` has no errors.

## Recovery

- Too few real sources: search with `aster-literature` first, then write only what the found papers support; leave placeholders for the rest.
- A paper you remember is not in `writing bib`: ask the person to add it to the Library, then cite it once the key exists.
- A family has no clear limiting assumption: say so, or merge it into a neighbouring family instead of padding.
