---
summary: 'The 5-line skeleton: your own plan by default; show it and wait for a yes only when asked to check first.'
when: Planning a section, when the person asks to check the outline first, or when the skeleton card or its status is mentioned.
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
    - check with me first
    - outline first
    - show me the skeleton
  ko:
    - 골격 확정
    - 논리 뼈대
    - 스켈레톤 카드
    - 스켈레톤 확정
    - 논문 스켈레톤
    - 스켈레톤 정리
    - 스켈레톤부터
    - 확인받고 작성
    - 뼈대 먼저
    - 구조 먼저
---

# The 5-line skeleton

## Why

Drafts written from code or notes bury the insight and order the argument like the code. Five lines fix the argument before any prose exists. The agent makes that decision and drafts; the person decides it only when they ask to check first, because a skeleton shown for every section is a chore.

## Do

Plan the five lines for the section you are about to draft. By default they are your own plan: you do not show them or wait for anyone, and the draft follows them.

Five lines:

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

Plan and save it:

- `node H/cli.mjs writing skeleton get --section <S>` prints the lines, notes, status and which required lines are still empty. A `confirmed` skeleton is the person's decision: follow it, and change it only after asking. Otherwise plan the lines yourself.
- Saving is optional. `node H/cli.mjs writing skeleton set --section <intro|method|experiments|abstract|related> --file -` reads `KEY: text` lines, then free notes (the paragraph plan, the Figure 1 plan, open questions, each EVIDENCE item resolved to a claim, table, caption, manuscript section or data file, else MISSING). Without `--review` it is a plan: the Writing page, inbox and phone show nothing, and nobody waits. It lives in the record folder as `writing/<section>.skeleton.md`.
- Five lines the person wrote themselves (in the request or notes) are their decision: save them with `skeleton set`, then draft.
- Any later change to the lines, by the person or the agent, makes the skeleton a draft again.

## Check first

Only when the person asks to check first ("check with me first", "outline first", "show me the skeleton", "확인받고 작성해", "뼈대 먼저 보여줘", "구조 먼저 잡아줘"), or the message carries a `writing outline check` context block (Settings, Research), which asks for it on every section.

1. Save the lines with `node H/cli.mjs writing skeleton set --section <S> --review --file -`. `--review` is what puts the card and an inbox item in front of the person.
2. Show the skeleton in the chat and stop. Do not draft.
3. Their answer:
   - On the Writing page or the chat card: they edit and confirm, and Aster sends you a message. Draft from the confirmed lines.
   - In the chat: "좋아", "ㅇㅇ", "진행", "OK", "go ahead" is a yes. Run `node H/cli.mjs writing skeleton confirm --section <S> --in-chat "<their words>"`, so the card and inbox clear, then draft.
   - Changes requested: apply them with `skeleton set --review`, show it again and stop. A yes with small edits: apply them, then confirm in the chat.
   - "Just write it": draft, keep MISSING items as visible placeholders, leave the skeleton as it is.

## Do not

- Ask the person to confirm a skeleton they did not ask to check, or save one with `--review` for them.
- Run `writing skeleton confirm` without `--in-chat` (the harness refuses it), or quote words the person did not type in the chat: the Writing page shows them as the reason for the confirmation.
- Write an INSIGHT that restates the GAP, or an APPROACH that is not a consequence of the INSIGHT.
- Resolve an EVIDENCE item to a number from memory; no source means MISSING.

## Checklist

- [ ] All five required lines are filled, and `writing skeleton get` lists nothing under "Still empty".
- [ ] Each EVIDENCE item points to a claim id, table, caption, section or data file, or says MISSING.
- [ ] `BUDGET` is set for the slot, and `TERM` is set when the method has a coined name.
- [ ] Asked to check first: saved with `--review`, shown in the chat, and the draft waited for a yes.

## Recovery

`skeleton set` reports "No skeleton lines found": write each line as `KEY: text` with one of the listed keys (a line may continue on the next lines and runs at most 2,000 characters; lines left out of a later `set` keep their text). A skeleton that was asked about stays asked after a later `set`. The person's answer contradicts a line: save their wording, do not argue it into the draft. An older skeleton is a plan nobody waits on; to put it in front of the person, `set --review` it with the same lines.
