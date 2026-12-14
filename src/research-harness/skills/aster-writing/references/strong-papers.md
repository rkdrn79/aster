---
summary: What strong papers do that naive drafts do not, and which writing-check lint families catch the gap.
when: Judging whether a draft argues or only describes, reading lint findings, or when text reads as generated.
triggers:
  commands:
    - writing\s+outline\b
  prompt:
    - what strong papers do
    - reads like ai
    - ai-sounding
    - generated prose
    - generic sentences
    - argue instead of describe
    - writing lint
    - lint families
    - hedge calibration
    - flagging
    - wl and ws
    - argues or only describes
    - obvious fix fails
    - writing outline
  ko:
    - 좋은 논문은
    - AI가 쓴 티
    - 생성한 글 같아
    - 논증하는 글
    - 린트 종류
---

# What strong papers do

## Why

Model-written papers no longer give themselves away by their words; they give themselves away by their reasoning. In 24 naive drafts written from code or notes, 20 had no citations and 20 no figure or table reference; 15 ordered the method like the code; 14 buried or lost the key insight; every method missed the derivation or analysis the paper was about; 12 had steps without a reason, undefined notation, or no alternative considered; 8 invented citation keys or credited the person's method to a published paper. The 18 published papers they were measured against cite, point at evidence, say why the obvious fix fails, and hedge causes while stating measurements flatly.

| Signal (median)                                  | Strong papers | Naive Claude |
| ------------------------------------------------ | ------------- | ------------ |
| Intro citations per 100 words                    | 1.76          | 0.74         |
| Intro hedges per 1,000 words                     | 2.6           | 0.0          |
| Method numbers per 100 words                     | 0.82          | 0.12         |
| Method "we/our" per 1,000 words                  | 27.5          | 15.0         |
| Method symbols used before definition, per 1,000 | 1.33          | 4.42         |
| Intro/method figure and table refs per 1,000     | 2.90          | 0.25         |

## Do

- **Show the gap** with a number, a figure, a construction or a cited failure; never assert it.
- **Credit prior work, then criticise its mechanism**: what it solves, then what in it causes the failure, with a measurement if one exists. Every criticised family gets a citation. Adjectives ("suboptimal", "limited", "struggles") are not criticism.
- **State the insight before the method's name**, in one sentence; the method follows ("Based on this analysis, we introduce ..."). Each claimed advantage names the prior mechanism it removes.
- **Order the method by idea, never by code**: problem setup in the baseline's notation, then what changes; or the objective's terms; or a derivation chain (obstacle, then the trick that removes it); or named design decisions. Intuition before formalism; after each key equation, a sentence on what it does.
- **Give every design choice a reason and "why not the obvious alternative"**: purpose clause, choice, counterfactual ("Using X instead would ... because ..."), pointer to the ablation. Frame a knob by its two failure modes.
- **Leave out or send to the appendix about 30% of what the code does**: flags, modes, padding, dtype, devices, distributed code, logging, clamps, initialisers, defaults that are not design decisions. No identifiers, flags or file names in prose; name the operation in words or math. Commit to one code path: a studied variant is an ablation, an option is not method prose.
- **Give every claim a number or a pointer** (number, `\ref`, `\cite`) in the same or the next sentence. Scope every superlative and aggregate ("among methods that use only ImageNet-1K", "on 15 tasks from 4 benchmarks", "up to 22.2x over sliding-window recomputation"). Unbounded words (always, never, any, guarantees) need a proof or the tested range.
- **State measurements flatly; hedge causes** ("we hypothesize", "this suggests", "we attribute"). Published introductions carry 1-7 hedges per 1,000 words; naive drafts carry none.
- **Reference figures and tables**: plan the teaser figure with the gap paragraph; every float is referenced and interpreted, in prose or in a caption that states the takeaway.
- **Define every symbol where it first appears** ("Let ... denote", a `where` clause after a display equation); one symbol per meaning. Write the baseline in the same notation.
- **Use present tense and "we"** for the method and its claims (published methods use "we" 15-32 times per 1,000 words; naive ones 1-15); past tense only for completed procedures.
- **Vary sentence length** and keep one short sentence for the key claim.

## Do not

- Write single-sentence paragraphs, restating last sentences, or "In summary, our contributions are" lists that repeat the paragraphs above.
- Open with template phrases ("In this paper, we propose a novel"); they read as generated.

## The lint families

`node H/cli.mjs writing check --file <tex> --section <S>` prefixes each finding by what it flags: WL lexical tells (generated-sounding words, boosters, template phrases, signposts, "significant" with no test); WS shape (length against the budget, run-in labels, lists, markdown, paragraph and sentence length, flat rhythm, results in the method); WH hedging (too many or stacked hedges, universals); WC claims and citations (numbers without claims, cite keys, citation density, unscoped superlatives, sweeps); WK code leaks (identifiers, engineering detail, options, `\texttt` in prose); WP paragraph logic (restating endings, topic sentence, passive voice, missing "we", tense, contribution recap); WF figures (unreferenced floats, undefined labels); WN notation (symbol before its definition); WX waivers. Exit 1 means an error. Waive a finding on its line with `% writing-check: allow CODE <reason>`.

## Checklist

- [ ] The gap carries a number, figure, construction or citation; the insight precedes the method's name.
- [ ] Every criticised family is credited, criticised by mechanism, and cited.
- [ ] Every design choice has a reason; no code identifier sits in prose.
- [ ] Each lint family's findings were read, and each one left standing has a reason.

## Recovery

The draft reads as generated but lint is clean: quote its three most generic sentences and rewrite them with this paper's specifics. A finding looks wrong: waive it with a reason, never delete the sentence that triggered it just to silence it.
