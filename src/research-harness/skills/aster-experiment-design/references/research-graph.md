---
summary: 'Dependent research work as a graph Aster runs: parallel nodes, write scopes, a verify node; you end your turn.'
when: Several dependent pieces of work (Runs, analysis, figures, writing, audit) can run in parallel and Aster should drive them after your turn ends.
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+graph\s+']
  prompt:
    [
      research graph,
      task graph,
      task dag,
      dag of,
      graph define,
      graph status,
      graph repair,
      verify node,
      write scope,
      parallel lanes
    ]
  ko: [연구 그래프, 리서치 그래프, 작업 그래프, 병렬로 돌려, 병렬로 진행]
---

<!-- Original Aster text; markers, limits and lint names follow rlaope/oh-my-hermes dag_run.py @71ce2a0 (MIT). -->

# Research graph

Dependent work Aster runs in parallel after your turn ends: say 3 seeds of training Runs, then analysis and a figure side by side, then the results section, an audit, a verify node. Commands: `aster research graph <verb>`, or the same `node H/cli.mjs graph <verb>` (`H` is the parent folder of the path `aster research harness-path` prints).

## Why

Aster's host (orcad on the server, or the desktop) schedules the graph, not the chat. It starts ready nodes itself: at most 3 agents at once per host (`agentSlots`, 1 to 8, caps one graph lower), GPU Runs only while the server has free GPUs per `aster gpu status`. It settles nodes from Run records and handoff files, flags a node with no progress for over 1 h as stuck, and wakes this chat with one summary message per pass on failures, stuck nodes and the end; node completions ride along after a 3-minute batch window.

## Do

1. Use a graph for several dependent steps with parallel parts. One Run: `run exec` and a watch (`aster-runs`). A tuning loop: `aster-research-loop`. One or two steps: do them yourself.
2. Definition, schema `aster_graph/v1`: `{"name", "goal"?, "experiment"?, "agentSlots"?, "nodes": [...]}`, at most 24 nodes. Node fields:
   - `id` (lowercase, digits, hyphens, at most 32), `kind` (`run|analysis|write|figure|audit|verify`), `prompt`, `dependsOn` (ids), `writeScope` (at most 16 project-relative paths or globs).
   - `category`, optional: orchestrate, experiment-design, writing, figures, analysis, review-claims, review-cross, rebuttal, literature, quick-edit, synthesize. Default: analysis→analysis, write→writing, figure→figures, audit→review-claims, verify→review-cross.
   - Run nodes: `run` `{command, experiment?, name?, time?, cwd?}`, `gpu` (count or true), `server` (another server, as `run exec --on`; needs `time`).
   - Verify nodes: `criteria` (1 to 12 claim ids), `prose` (default true). `human: true` makes a node a decision card.
3. Agent prompts (analysis, write, figure, audit) name `TASK:`, `DELIVERABLE:`, `SCOPE:`, `VERIFY:`, `STOP WHEN:`. None is refused; a partial set is lint advice.
4. Scopes that overlap as paths (`paper/` meets `paper/intro.tex`, `*.md` meets `docs/a.md`) need a direct `dependsOn` edge; an order through a third node does not count. Else define refuses: "These nodes write overlapping paths with no edge between them: …".
5. `aster research graph define <file|->`, then end your turn. Never call `graph ready` or `graph settle` while Aster schedules; they exist only for running by hand with no Aster host.
6. Each worker writes `<record root>/graphs/<graph>/<node>.md`, first line `STATUS: done`, `STATUS: failed — <why>` or `STATUS: blocked — needs <path>`. Hook rule `graph-node-write-scope` denies its project writes outside its `writeScope`; temp files outside the project pass.
7. Put a human node before a big GPU Run; only the person approves or declines its card.
8. Verify is deterministic first: a claim is met only when every Run it cites is at least `measured` and the claim audit finds the manuscript value equal to the Run value; only then a review-cross worker (another provider) reads the prose around it. Verdict `verified | unverified | verify_failed`, reasons such as `criteria_unmet:<ids>`, `criteria_unobserved:<ids>`, `verification_misses:<ids>`, `no_verification_node`. `graph report <id>` prints the state brief, the graph summary and `CRITERION <id>: <status>` lines.
9. Lint advice never refuses: `serial_graph` (5 or more nodes, mostly one chain: split into parallel lanes), `no_verification_node`, `no_review_node` (writers, no audit), `no_judgement_node` (4 or more nodes, no human, experiment-design or synthesize node), `missing_markers:<id>:…`.

A diamond; `…` stands for the five markers:

<!-- prettier-ignore -->
```json
{"name": "main results", "experiment": "main", "nodes": [
 {"id": "approve", "kind": "run", "human": true, "prompt": "Approve 1 GPU for 6 h?"},
 {"id": "train", "kind": "run", "dependsOn": ["approve"], "gpu": 1, "run": {"command": "python train.py"}},
 {"id": "stats", "kind": "analysis", "dependsOn": ["train"], "writeScope": ["analysis/main/"],
  "prompt": "TASK: mean, 95% CI. DELIVERABLE: analysis/main/table.md. SCOPE: analysis/main/. VERIFY: values from Run metrics. STOP WHEN: table written."},
 {"id": "fig", "kind": "figure", "dependsOn": ["train"], "writeScope": ["figures/curves/"], "prompt": "…"},
 {"id": "results", "kind": "write", "dependsOn": ["stats", "fig"], "writeScope": ["paper/sections/results.tex"], "prompt": "…"},
 {"id": "audit", "kind": "audit", "dependsOn": ["results"], "prompt": "…"},
 {"id": "check", "kind": "verify", "dependsOn": ["audit"], "criteria": ["C1", "C2"]}]}
```

## Good / bad

- Bad: `results` writes `paper/`, `intro` writes `paper/intro.tex`, no edge (refused). Good: `results` writes `paper/sections/results.tex`, or `intro` depends on `results`.
- Bad: `"prompt": "write the results section"` (refused). Good: all five markers, `SCOPE:` naming the `writeScope` paths, a `STOP WHEN:` you can check.

## Don't

- Do not poll `graph status` or sleep after define; the wake message comes to this chat.
- Do not give two parallel nodes one shared file; give each its own and one later node that merges.
- Do not edit a worker's handoff; it is the node's result.

## Checklist

- [ ] Parallel lanes, a human node before big GPU Runs, an audit node, one verify node with claim ids.
- [ ] Five markers in every agent prompt; overlapping scopes have a direct edge.
- [ ] Defined once, then the turn ended.

## Recovery

- A node failed: `aster research graph repair <id> --node <n>` runs it again; `--file nodes.json` adds repair nodes that stand in for it once they all pass (a verify node re-runs after them). At most 2 repairs per original node.
- More work after the end: `graph extend <id> --file nodes.json` adds a round (2 rounds). `graph cancel <id> [--node <n>]` stops. `graph status [<id>]` shows layers, states, critical path.
- Stuck or `STATUS: blocked`: read the handoff, then repair or cancel. Still failing or `unverified` after 2 repairs: stop and tell the person.
