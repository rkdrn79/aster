---
summary: 'Three gates before a reply is ready: provenance of facts, approval of promises, and coverage of every point.'
when: 'Before you run assemble, or tell the person a reply or the whole rebuttal is ready for their decision.'
triggers:
  commands: ['rebuttal\s+assemble\b']
  prompt:
    [
      is the rebuttal ready,
      check the rebuttal,
      check the replies,
      every concern answered,
      missing concern,
      unanswered point,
      grounded reply,
      overpromise,
      promise the person did not approve,
      unapproved promise,
      traces to a run,
      every number in the replies,
      is the rebuttal ready
    ]
  ko:
    [
      반박문 점검,
      제출 전 확인,
      빠진 지적,
      답변 누락,
      근거 확인,
      약속 과다,
      빠진 지적이 없는지,
      답변 근거 확인
    ]
---

<!-- Adapted for Aster from wanshuiyin/Auto-claude-code-research-in-sleep skills/skills-codex/rebuttal (safety model and lints) @676f77f0 (MIT, (c) 2026 wanshuiyin); rewritten for Aster. -->

# Safety gates

## Why

A rebuttal is read by reviewers and a meta-reviewer, and cannot be unsent. The three failures that hurt most are a fact with no source, a promise nobody approved, and a concern that quietly disappeared. Checking three gates before `assemble` catches each while the reply is still editable. A gate drives the decision; passing all three does not prove the reply is good.

## Do

Run the gates in this order, on every reply that changed, and again before telling the person the rebuttal is ready.

**1. Provenance: every fact has a source.** Each factual sentence maps to one of: the paper (a section, table or equation), the review (a quoted point), or a result the person confirmed (a Run you can name through `run show`, or a number they gave). A fact with no source becomes `[TBD: ...]`. Numbers from Runs match `claim list` or `run show`; numbers from the paper match the manuscript as printed.

**2. Commitment: every promise is accounted for.** Each promise in a reply is one of: already done in the paper, approved by the person for this rebuttal, or stated plainly as future work. Check it with `promises list`: each promise in the text has a record, and each record has the person's approval. Unapproved promises are rewritten as future work or removed. A promise that implies a manuscript edit needs a proposed `paper propose` change.

**3. Coverage: no concern disappears.** Every point ends in one of three states: answered in a cluster, deferred on purpose (say why), or needs the person.

- `node H/cli.mjs rebuttal clusters list` prints unclustered points; `points list` shows each point's cluster. A point in no cluster is a gap unless it was left out deliberately and noted.
- A cluster still at `todo` has no reply; one at `drafting` is incomplete.
- A one-sided or empty list of concerns for a reviewer who wrote a long review means the split missed points: reread the review.

**Then check the shared text.**

- Consistency: replies to different reviewers do not contradict each other or the general response.
- Tone: not aggressive, not submissive, not evasive.
- Limits: `assemble` exits 0 for every reply (see its character counts); when over the limit, shorten wording, not coverage.

Report the result in the chat as passed, failed or needs-the-person per gate, naming each failing point or promise ID.

## Do not

- Run `assemble` and report success when a gate failed.
- Call a reply ready: only the person marks a reply Ready.
- Fix a gate failure by deleting the point, the promise or the review text.
- Count a quoted `[TBD: ...]` as covered; it is a gap with a label.

## Checklist

- [ ] Provenance: no factual sentence without a paper, review or confirmed-result source.
- [ ] Commitment: every promise has a `promises list` record and the person's approval; paper-edit promises have a proposed change.
- [ ] Coverage: `clusters list` shows no unclustered points; no cluster is still `todo`.
- [ ] Consistency and tone read across all reviewers.
- [ ] `assemble` exited 0 for each needed format.

## Recovery

- A fact has no source: write `[TBD: ...]` and propose the Experiment, or ask the person for the result.
- An unapproved promise is already in a reply: `response revise` it into future work and tell the person.
- A point has no cluster: add it to the right cluster with `clusters set`, keeping existing IDs, then draft its answer.
