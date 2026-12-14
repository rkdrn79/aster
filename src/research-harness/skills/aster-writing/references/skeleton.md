---
summary: "The 5-line skeleton (GAP, WHY-NOT, INSIGHT, APPROACH, EVIDENCE): write, save, show, and wait for the person's confirm."
when: Before drafting an introduction, abstract, method or experiments section, or when the skeleton card or its status is mentioned.
triggers:
  commands:
    - writing\s+skeleton\s+(?:get|set|confirm)\b
  paths:
    - '**/.aster/writing/*.skeleton.md'
    - '**/research/writing/*.skeleton.md'
  prompt:
    - five-line skeleton
    - 5-line skeleton
    - gap why-not insight
    - logic skeleton
    - skeleton card
    - confirm the skeleton
    - state the gap
    - one line each
    - writing skeleton
    - paper skeleton
    - skeleton lines
    - .skeleton.md
  ko:
    - 골격 확정
    - 논리 뼈대
    - 스켈레톤 카드
    - 스켈레톤 확정
    - 논문 스켈레톤
    - 스켈레톤 정리
    - 스켈레톤부터
---

# The 5-line skeleton

## Why

Drafts written from code or notes bury the insight and order the argument like the code. Five lines the person confirms fix the argument before any prose exists, so the draft is a consequence of a decision the person made.

## Do

Write or receive five lines, then get the person's confirmation:

```
GAP:      who fails at what, and the evidence that shows it (number, figure, citation, construction)
WHY-NOT:  the obvious fix, what it does solve, and the mechanism by which it still fails
INSIGHT:  one sentence: the finding, hypothesis, reframing or principle that explains the gap
APPROACH: what we do, stated as a consequence of the insight, in one sentence
EVIDENCE: 2-3 headline results with numbers and scope, each with a claim id or a table/figure
```

Optional lines: `BUDGET` (words and paragraphs for the slot), `CONTEXT` (the field, one line), `LOSES` (where the method loses or costs more, and why), `TERM` (the coined name, reused verbatim everywhere), `VARIANT`, `CONTRIBUTIONS` (2-4 verifiable items), `ORDER` (the method's subsections, by idea), `OMIT` (code detail left out), `QUESTIONS` (what the experiments answer).

`VARIANT` names the intro's shape: classic gap (context, gap with evidence, prior fixes fail by mechanism, insight, approach, results); diagnostic question ("why does X work in A but not B?", numbered candidate answers, each remaining answer becomes a design); observation-led (naive fix, it fails, we observe and name a phenomenon, explain its cause, the fix follows); reframing (the field solves P as A, we recast it as B, name what B removes); method-forward (what we do, why it is hard, two fixes, contributions).

Example, compressed from StreamingLLM:

```
GAP:      LLMs cannot stream: the KV cache grows without bound and perplexity explodes past the training length (Fig. 1).
WHY-NOT:  Window attention bounds memory but collapses as soon as the first tokens are evicted (Fig. 3).
INSIGHT:  Models dump attention on the first tokens regardless of meaning, because softmax must sum to one and initial tokens are visible to all.
APPROACH: Keep the KV of 4 initial tokens plus a rolling window; assign positions within the cache; no fine-tuning.
EVIDENCE: Stable perplexity to 4M tokens on 4 model families (claim c3); 22.2x faster than sliding-window recomputation (claim c5).
TERM:     attention sink
```

Save and show it:

- `node H/cli.mjs writing skeleton set --section <intro|method|experiments|abstract|related> --file -` reads `KEY: text` lines, then free notes. The notes hold the paragraph plan (each paragraph's role, evidence, citations and figure), the Figure 1 plan, open questions, and each EVIDENCE item resolved to a claim, a table, a caption, a section of the manuscript or a data file, else marked MISSING.
- `node H/cli.mjs writing skeleton get --section <S>` prints the lines, notes, status (`draft` or `confirmed`) and which required lines are still empty. The file lives in the record folder as `writing/<section>.skeleton.md`.
- Show the skeleton in the chat and stop. The person edits and confirms it on the skeleton card of Aster's Writing page, and Aster sends you a message when they do.
- If they answer in the chat instead ("confirmed", "just write it"), go ahead and keep MISSING items as visible placeholders.
- Five lines the person wrote themselves (in the request or their notes) are already their decision: save them with `skeleton set`, then draft.
- Any later change to the lines, by the person or the agent, makes the skeleton a draft again.

## Do not

- Run `writing skeleton confirm`: the harness refuses it in agent sessions, because the confirmation is the person's.
- Draft from an unconfirmed skeleton unless the person says to write anyway.
- Write an INSIGHT that restates the GAP, or an APPROACH that is not a consequence of the INSIGHT.
- Resolve an EVIDENCE item to a number from memory; no source means MISSING.

## Checklist

- [ ] All five required lines are filled, and `writing skeleton get` lists nothing under "Still empty".
- [ ] Each EVIDENCE item points to a claim id, table, caption, section or data file, or says MISSING.
- [ ] `BUDGET` is set for the slot, and `TERM` is set when the method has a coined name.
- [ ] The skeleton was shown in the chat and the draft waited for the person's confirm.

## Recovery

`skeleton set` reports "No skeleton lines found": write each line as `KEY: text` with one of the listed keys (a line may continue on the next lines and runs at most 2,000 characters; lines left out of a later `set` keep their text). The status flips back to `draft` after an edit: show the change and wait again, or follow the person's "write anyway". The person's answer contradicts a line: save their wording, do not argue it into the draft.
