---
summary: Draft cluster replies, revise one passage, understand Undo and Ask first, and save reading translations.
when: 'Writing or revising a reply, opening or general response, or saving a translation of one.'
triggers:
  commands: ['rebuttal\s+(?:response|translate)\b']
  paths: ['**/responses/*.md', '**/rebuttal*.md']
  prompt:
    [
      draft the reply,
      write the response,
      revise the reply,
      edited by the agent,
      undo the edit,
      translate the reply,
      reading language,
      general response intro,
      answer for cluster,
      reply for cluster,
      reply to r1,
      reply to r2,
      reply to r3,
      paragraph of the reply,
      cluster reply,
      rebuttal ask first
    ]
  ko:
    [
      답변 초안,
      답변 수정,
      반박문 작성,
      번역 저장,
      읽기 번역,
      실행 취소,
      답변 번역,
      답변을 한국어,
      답변을 번역,
      한국어로도 저장
    ]
---

# Drafting replies, edits and translations

## Why

A reply is the person's voice to a reviewer. Agent text lands in it directly, so it must build on what is written and stay checkable: invented numbers, dropped citations or a rewritten reply the person had already polished cost more than a slow draft.

## Do

**Draft.** Answer first, then evidence with real numbers from Runs (`context`, `run show`), then the paper change. Write `[TBD: ...]` where a result does not exist and propose the Experiment that would produce it. Record each promise with `promises add` as you make it. Keep every number and citation unless the request says otherwise, and never add one.

```bash
node H/cli.mjs rebuttal response set --rebuttal <slug> --cluster C3 --file - < answer.md
node H/cli.mjs rebuttal response set --rebuttal <slug> --opening R1 --file - < opening.md
node H/cli.mjs rebuttal response set --rebuttal <slug> --general intro --file - < general.md
```

**Edits apply directly and can be undone.**

- `response set` and `response revise` put your text in the reply, also over text the person wrote. The harness first keeps the earlier text as a version, and Aster shows "Edited by the agent" with a one-click Undo.
- Build on what is written instead of starting over, and change only the replies you were asked about.
- With `"agentEdits": "ask"` in `rebuttal.json` (Ask first), text over a written reply waits as a proposal the person accepts or discards; the command output says which happened.
- If the person is typing in that reply, Aster keeps their words and holds yours as a suggestion.
- In `clusters set`, a `response` on a cluster that already has a reply is used only when other replies merge into it; otherwise use `response set`.
- Pass the `--turn` and `--request` Aster gives you. Only the person marks a reply Ready (`--status done` is refused).

**Revise.** To change part of a reply, send `response revise` with the exact passage; a whole-reply revision goes through `response set`.

```bash
node H/cli.mjs rebuttal response revise --rebuttal <slug> --cluster C3 --file - <<< '{"find":"exact passage","replace":"new passage"}'
```

**Translations.** When Aster says the person reads in another language:

- Write the replies in the review language and, in the same turn, save a translation of each reply, opening or general text you saved: `translate set --language ko --file -` with `{"items":[{"key":"reply:C3","text":"..."}]}`; add `"proposal":"X4"` for text that waits as proposal X4.
- Keys: `quote:R1-W2`, `summary:R1-W2`, `title:C3`, `reply:C3`, `reply:opening:R1`, `reply:general:intro`, `review:R1`, `review:R1-round-2`.
- When asked to translate, `translate list --language ko --todo` gives every missing or outdated item with its source.
- Translate faithfully; keep numbers, math, citations, IDs and `[TBD: ...]` as written. The harness stores each translation with the hash of its source, so a later edit marks it outdated.
- Translations are for reading only; never change a reply, concern or review to translate it.

## Do not

- Start over on a reply the person edited; patch it with `response revise`.
- Edit a reply the request did not name.
- Fill a gap with a plausible number; write `[TBD: ...]`.
- Mark a reply Ready or `done`.
- Use a translation as the text to submit.

## Checklist

- [ ] The reply opens with the direct answer, then evidence, then the paper change.
- [ ] Every number traces to a Run, the paper or a result the person confirmed; gaps read `[TBD: ...]`.
- [ ] Each promise made in the text exists as a `promises add` record.
- [ ] `--turn` and `--request` were passed; no `--status done`.
- [ ] A translation was saved for each text written for a reader in another language.

## Recovery

- Text waits as a proposal: say so in the chat and stop; do not resend it.
- The `find` passage was not found: reread the reply with `rebuttal show` and copy the exact wording, or use `response set` for the whole reply.
- A translation shows outdated: the source changed; run `translate list --todo` and save the missing items.
