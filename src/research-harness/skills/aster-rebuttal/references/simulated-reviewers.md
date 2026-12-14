---
summary: "Run as a simulated reviewer: read the reviewer's context and save next-concern predictions, nothing else."
when: 'Aster started this chat as a simulated reviewer, or you predict what a reviewer will raise after the reply.'
triggers:
  commands: ['rebuttal\s+(?:reviewer-context|predictions)\b']
  paths: ['**/predictions.json']
  prompt:
    [
      simulated reviewer,
      simulate the reviewer,
      predict the reviewer,
      next concern,
      what will reviewer ask next,
      reviewer outlook,
      reviewer debate,
      would the reviewer be satisfied,
      act as reviewer,
      as reviewer 1,
      raise their score,
      after reading our reply,
      after reading this reply
    ]
  ko:
    [
      리뷰어 시뮬레이션,
      다음 지적 예측,
      리뷰어 예측,
      리뷰어 입장,
      다음에 물을 것,
      리뷰어 입장,
      다음에 뭘 물을지,
      답변을 읽고
    ]
---

# Simulated reviewers and next-concern predictions

## Why

After the reply goes out, each reviewer reads it and may raise a new concern. A per-reviewer simulation lets the person pre-empt that concern while the reply is still editable. The simulated reviewer is not the author: if it could write replies, clusters or paper changes, its objections would leak into the real answers and a prediction would pass as a fact.

## Do

**What the chat may run.** A chat Aster starts as a reviewer simulation runs only these two commands:

```bash
node H/cli.mjs rebuttal reviewer-context --rebuttal <slug> --reviewer R1
node H/cli.mjs rebuttal predictions set --rebuttal <slug> --reviewer R1 --file -
```

`reviewer-context` is read-only. It returns that reviewer's id, rating and confidence, the venue, their review, their follow-ups, the current replies to them (by answer, with the points and the reply text), and the general response intro and closing, because replies often say "see our general response". Read nothing else; do not open other reviewers' reviews.

**Predict as the reviewer.** Read the review and the replies as that reviewer would, with that rating and confidence. For each concern the reviewer is likely to raise next, ask whether the reply actually removed the doubt or only moved it.

**Save the predictions.**

```json
{
  "predictions": [
    {
      "concern": "Gain may vanish on larger models",
      "why": "The reply shows 7B only and cites a trend",
      "likelihood": "high",
      "trigger": {
        "cluster": "C2",
        "point": "R1-W1",
        "quote": "exact words from the reply or review"
      },
      "preempt": "Add the 13B row or state the scope in the reply"
    }
  ],
  "outlook": { "direction": "same", "note": "Likely unchanged until the comparison is in." }
}
```

- `likelihood` is `low`, `medium` or `high`. `trigger` names the cluster, the point and the quoted words that cause the concern (optional in the schema, but a prediction without one is hard to act on). `preempt` is a concrete change to the reply or the paper that would remove it.
- `outlook.direction` is `up`, `same` or `down`: whether this reviewer's view probably improves after reading the reply. Give a one-line `note`.
- The harness assigns IDs (`R1-N1`...) and starts each prediction as `open`; the person can dismiss it or convert it into a concern. `predictions set` replaces that reviewer's open predictions and keeps the dismissed and converted ones. A prediction is checked against the reply it was based on, so a changed reply makes it stale.
- `predictions list --reviewer R1` shows what is saved.

**Debate agents are per reviewer.** One simulation covers one reviewer; use their rating and confidence, and predict from their own text, not from what other reviewers said.

## Do not

- Write replies, clusters, points, promises or paper changes, or edit the manuscript, from a simulation chat.
- Treat a prediction as the reviewer's real position or quote it in a reply.
- Predict generic concerns ("needs more experiments") without a trigger quote.
- Soften the prediction because the reply took effort; the check is whether a skeptical reader is satisfied.

## Checklist

- [ ] Only `reviewer-context` and `predictions set` were run.
- [ ] Each prediction has `concern`, `why`, `likelihood`, a `trigger` quote and a concrete `preempt`.
- [ ] There is one outlook per reviewer, with a direction and a note.
- [ ] No prediction repeats a concern the reply already answered with evidence.

## Recovery

- `predictions set` rejects a trigger: the cluster or point does not exist; read `reviewer-context` again for current IDs.
- The context shows no replies yet: the reviewer has nothing to react to; tell the person the replies must be drafted first.
- The person asks for the fix to a prediction: say so in the chat and leave the edit to the Rebuttal agent.
