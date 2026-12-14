---
summary: Split reviews into atomic points, group them into clusters, and regroup without losing a written reply.
when: 'Turning pasted reviews into points and clusters, or merging, splitting, moving or removing clusters.'
triggers:
  commands: ['rebuttal\s+(?:points|clusters)\b']
  prompt:
    [
      split the review,
      atomic points,
      group the concerns,
      cluster the points,
      regroup,
      merge clusters,
      split a cluster,
      points set,
      clusters set,
      shared concern,
      make one answer,
      one answer for
    ]
  ko: [리뷰 쪼개기, 지적 묶기, 클러스터, 포인트 분리, 같은 지적 합치기, 비슷한 것끼리 묶, 지적을 묶]
---

# Points and clusters

## Why

A reply is only as good as the unit it answers. Review text mixes praise, summaries and several concerns in one paragraph; answering by paragraph leaves concerns unanswered. Atomic points with verbatim quotes keep every concern visible, and clusters let one answer serve several reviewers. Regrouping must not destroy a reply the person may already have edited.

## Do

**Split.**

- One concern, request or question per point; skip summaries and praise.
- IDs follow review order: `R1-W2` weakness, `R1-Q1` question, `R1-M1` minor; the letter matches `kind`.
- The `quote` is the review's exact text. The harness finds its offsets and rejects a quote it cannot find.
- `points set --file -` replaces all points; add `--reviewer R2` to replace one reviewer's points only.

**Group.**

- Points that one answer serves share a cluster, across reviewers. A point is in at most one cluster.
- `clusters set` replaces the list and keeps each cluster's draft by ID, so keep the IDs of clusters that stay the same.
- Give each cluster an `action`: `experiment` (needs a new run), `text` (a paper change), or `clarify` (a reply only), a short `plan`, and `manuscript` (`file`, `line`, `anchor`) when a paper location is known.

**Regroup.** Merging, splitting, moving points between clusters and removing clusters are all allowed, also when the clusters have written replies; no written text is lost.

- A reply whose cluster goes away moves to the cluster that takes its first point, joined after that cluster's reply as a new paragraph.
- When you merge answered clusters, send the merged reply as the surviving entry's `response` in the same `clusters set`.
- A split keeps the reply with the cluster that keeps the ID (or the first part); other parts start empty unless their entry has a `response`.
- A cluster with a reply and nowhere to go (its points left every cluster, or `points set` dropped them) is archived with its reply in `regroups.json`, restorable in Aster.
- Every replaced reply is kept as a version; promises, paper changes and predictions follow their cluster; translations go outdated.
- One regroup is one change the person can undo. Pass `--turn` and `--request`.
- When the rebuttal is set to Ask first, a regroup that touches a written reply waits as one proposal, and so does one that lands while the person is typing in an affected reply. The command output says which happened.

## Do not

- Put summaries, praise or a restated paper description into points.
- Paraphrase a quote, or merge two concerns into one point to save effort.
- Rebuild clusters with new IDs when the grouping did not change; drafts follow IDs.
- Use `points set` without `--reviewer` to fix one reviewer's points; it replaces everyone's.

## Checklist

- [ ] Every point's quote appears verbatim in its review (the harness accepted it).
- [ ] `points list` shows every point in exactly one cluster (`clusters list`), or the point is deliberately left out and noted.
- [ ] Each cluster has `action`, `plan` and, for `text` and `experiment` clusters, a `manuscript` location or `experiment` slug.
- [ ] Unchanged clusters kept their IDs across `clusters set`.

## Recovery

- `points set` rejected a quote: reread `reviews/<R>.md`, copy the exact sentence, and resend.
- A merge dropped a reply you wanted: it sits as a version or in the `regroups.json` archive; tell the person to restore it in Aster rather than retyping it.
- The output says the regroup is waiting as a proposal: stop and let the person accept it; do not resend.
