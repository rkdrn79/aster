---
summary: 'Compare variants as a tree of Runs: one fixed run command, config on each node, a small fan per decision, then descend.'
when: You plan or run a loop of variants (sweeps, ablation chains, tuning rounds) and need results that stay comparable.
triggers:
  prompt:
    [
      experiment tree,
      tree of runs,
      branch per variant,
      fixed run command,
      descend onto the winner,
      frozen node,
      sweep of variants,
      promote the winner,
      branching every variant,
      descend from the winner,
      from the winner,
      variant from the root
    ]
  ko:
    [
      실험 트리,
      변형별 브랜치,
      고정된 실행 명령,
      승자에서 이어가기,
      반복 실험 구조,
      브랜치를 만들,
      같은 실행 명령,
      변형마다
    ]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/ulw-loop (its experiment-tree file) @2ab733f (MIT, (c) 2026 oh-my-hermes contributors), which credits practices of alphaXiv/OpenResearch; no upstream text reproduced. Rewritten for Aster; ML sections are Aster's own. -->

# Experiment tree

Where each variant sits and what it may differ in, so many attempts stay comparable. It backs `aster-research-loop` (the person starts it) and the plan's stages, where S2 to S3 cells hang off a winner. `node H/cli.mjs` is the research harness; `H` is the parent folder of the path `aster research harness-path` prints.

## Why

Loops fail in two shapes. A flat fan makes every variant a child of the start, so every result is measured against the start and wins never stack. A long chain stacks options of one open decision as if each built on the last. Both make results incomparable, and a run command that drifts between nodes makes them worse.

## Do

1. Root: the baseline code and the one run command that trains or evaluates and prints the metric. Every other node is a branch from its parent with the same code and the same command. The command and its environment are fixed for the whole tree: every node runs `node H/cli.mjs run exec --experiment <slug> --name <node> -- <the command>`, where only `--name` changes and the part after `--` is identical.
2. A node differs from its parent only in committed code or config on its own branch. A hyperparameter goes in a config file on that branch, never in the command line or an env prefix such as `LR=3e-4 python train.py`. When a proposal carries the node, `proposal add --config-changes '{"lr":"1e-4"}'` names exactly what differs from the parent.
3. If the run contract has to change (metric, data split, evaluation code), start a new root with a new baseline. Results under the old contract are never compared with the new one.
4. Provisional, then frozen: a node is provisional until a run answers its question; fix setup problems (a missing dependency, a wrong path, a crash before the metric prints) on that branch as repairs, not new nodes. A node freezes the moment a run reports its metric, root included, and its branch is never edited again; a disappointing result is still a result. To try an idea on a frozen node, branch a child.
5. Repair limit: after two runs in a row on one node answer nothing, stop and ask the person instead of repairing a third time. The same failure on a second node is one setup problem: ask once.
6. Shape: before making X a child of Y, name what Y established that X builds on. If you can ("Y is the learning-rate winner; X keeps it and changes the architecture") X is Y's child. If you cannot, because X and Y are options of one open decision (lr 2e-5 against 3e-5), they are siblings under one parent. Width is the open options of one decision; depth is decisions already settled, one level per kept winner. A new round hangs off the previous winner, never off the root. Re-read the tree each round: a wide row of root children with no grandchildren means you are fanning when you should descend.
7. After each finished run choose one move and write it with `loop note --experiment <slug> --kind decision --text "<move>: <why>"`: `repair` (the run answered nothing), `refill` (inconclusive or worse: run the next queued sibling of the same decision), `promote` (a clear win beyond noise: it becomes the parent of the next round), `stop` (goal met or branch exhausted). An equal metric keeps the simpler node.
8. Exhausted line: after about three runs in a row that fail or regress against their parent, stop varying that line. Record the decision, go back to the last winner, and ask the person for a new idea before opening another line.
9. Fence: the files the loop may not edit are the run command, the evaluation code, the data splits and the metric definition. In Aster the frozen scorer and held-out data sit in the sealed evaluator folder (`sealed`, `.sealed`, `.aster/evaluator`), read-only. The agent that builds a node does not judge it: the sealed scorer produces the metric, and a close call goes to the person.
10. When the loop stops, write the tree down as an analysis note (`analysis add`): each node's branch, parent, what it changed, its metric and its move.

## Don't

- Do not put a hyperparameter in a launch command that another node did not also pass.
- Do not edit a frozen node's branch or its metric code to rescue a bad result.
- Do not compare a node with the root when its real parent is a round-one winner.
- Do not repair a node a third time; ask.
- Do not treat a tree as permission to launch compute: each Run still needs its approval or a granted budget.

## Checklist

- [ ] One run command and environment for every node; the contract was not changed mid-tree.
- [ ] Each node's config differs from its parent's in named keys only.
- [ ] Each completed run has a recorded move; no frozen branch was edited.
- [ ] The latest round hangs off the previous winner.

## Recovery

- Two repairs failed on one node: record `loop note --kind checkpoint` with what you tried, then stop and ask.
- Two siblings tie within noise: keep the simpler one and say the other was not worse; add seeds only if the next round depends on the gap.
- The metric code must change: start a new root and re-run the baseline there.
- Stop and ask the person when the evaluation or sealed scorer seems wrong, when the same setup failure hits two nodes, or when three runs in a row regress and no new idea is in the notes.
