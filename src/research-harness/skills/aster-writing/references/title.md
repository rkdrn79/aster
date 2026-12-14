---
summary: Choose or revise the paper title so it states the finding at the evidence's strength, is searchable and is unique.
when: Proposing, shortening or checking the title, or naming the method or a coined term.
triggers:
  paths:
    - '**/title.tex'
  kinds:
    - title
  prompt:
    - paper title
    - the title of the paper
    - title options
    - rename the paper
    - method name
    - name for the method
    - title is too long
    - good title for
    - what should we call
    - call the method
    - title.tex
  ko:
    - 제목
    - 논문 제목
    - 타이틀
    - 방법 이름
    - 제목 후보
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing phase5-paper-drafting (Step 5.0) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Title

## Why

The title is the most-read line of the paper and decides whether anyone opens the abstract. Drafted titles tend to overclaim ("outperforms all"), to be generic ("An Approach to Improving ..."), or to carry a method name that the body never uses.

## Do

1. Choose the title after the abstract is final, so it promises what the abstract delivers and nothing more. Scope it like any other claim: the title states the finding at the strength of the evidence ("Scaling Data-Constrained Language Models" implies a scope the experiments must cover).
2. Pick one of three shapes: the contribution or finding stated plainly; a surprising result; the method name plus what it does ("DPO: Direct Preference Optimization of Language Models").
3. Include the method's name when it has one, so the paper can be cited. That name is the skeleton's TERM line: coin it once and reuse the exact string in the abstract, introduction, method, experiments and conclusion.
4. Include one or two keywords a searcher would type. Keep it to about 15 words or fewer.
5. Use a colon only when both halves carry meaning. If the half before the colon is a bare name, check the half after it names the contribution.
6. Test it cold: would a reviewer in the field know the domain and the contribution from the title alone?
7. Check for collisions before settling: `node H/cli.mjs papers search '"exact title words"'` (quote the phrase; arXiv relevance search needs every word to match). Report any near-identical title to the person.
8. Offer two or three candidates with one line on what each emphasises, then let the person choose. The title is their decision.
9. For a blind submission, avoid a name that works as a signature of one group (a lab or system name with a public history); the audit for this belongs to the submission checklist.

## Do not

- Use jargon only a subfield insider parses, or a title longer than about 15 words.
- Claim "novel", "state-of-the-art", "first" or "all" in the title.
- Change the coined term in the title without changing it everywhere; `writing check` lints section prose and `\title{}` sits outside it, so grep the manuscript for the old string.
- Rename the paper mid-revision without telling the person: claims, the Library entry and the rebuttal may quote the old title.

## Good / bad

- Bad: "A Novel Approach to Improving Preference Learning for Language Models".
- Good: "Direct Preference Optimization: Your Language Model Is Secretly a Reward Model". Both halves carry meaning: a method name and the insight.

## Checklist

- [ ] The title agrees with the final abstract and with the contribution list.
- [ ] The method name appears exactly as in the body (`rg -n "<name>" paper/`).
- [ ] No unscoped superlative or "novel"; about 15 words or fewer.
- [ ] `papers search` on the quoted title found no near-duplicate, or the person saw it.
- [ ] Two or three candidates were shown, and the person's choice is the one written.

## Recovery

- The person's title overclaims: keep it, say which claim the evidence does not cover, and offer a scoped variant.
- The method has no name yet: propose one short, searchable name and ask; leave `\title{}` unchanged until they answer.
- A collision turns up late: report it with the arXiv id and let the person decide; never silently rename.
