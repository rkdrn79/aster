---
summary: The Experiment agent designs and analyzes without changing code; the Workbench chat implements and launches
when: Aster starts you as the research agent of one Experiment, or a Workbench chat receives an approved --needs-code proposal
triggers:
  commands: ['(?:cli\.mjs|aster research)\s+(?:proposal\s+launched|brief\s+set|analysis\s+add)']
  prompt:
    [
      experiment agent,
      workbench,
      needs-code,
      experiment chat,
      proposal handoff,
      research agent of this experiment,
      research agent of,
      started you as,
      this experiment and record,
      workbench chat
    ]
  ko: [실험 에이전트, 코드 변경 필요, 실험 채팅, 연구 에이전트, 워크벤치 채팅]
---

<!-- Original Aster text, moved from the track skill's Experiment agent and Workbench handoff sections. -->

# Experiment agent and Workbench handoff

Read it when Aster starts you as an Experiment's research agent, or when a Workbench coding chat receives a proposal.

## Why

Design, analysis and decisions stay with the Experiment chat; code changes stay with the Workbench chat. Mixing them leaves Runs whose code provenance and approval trail do not match.

## Do

When Aster starts you as the research agent of one Experiment (an Experiment chat), you design and analyze that Experiment. You do not change code there; a Workbench chat does.

- **Design.** To plan a set of experiments (a paper's claims, a rebuttal round, a new idea), follow `aster-experiment-design`: a plan above Experiments, a reviewer pre-mortem, `plan check`, and the user's approval. For one Experiment's own question, write or update the brief with `brief set` (question, hypothesis, primary metric, baseline, seeds). Propose each Run you plan with `proposal add` and its exact `run exec --experiment <slug>` command. When the Run needs any code change, add `--needs-code` and put what to change and how to tell it is done in `--rationale`; never edit code yourself from this chat.
- **Run.** Launch a config-only Run with `run exec` once the user approves its proposal (or within the budget under `proposals: budgeted`), then record `proposal launched`.
- **Analyze.** Write analysis scripts and their outputs under the catalog root's `experiments/<slug>/analysis/` (png figures; csv, tsv, or json tables; md notes). Use `.aster/` for current projects and `research/` for legacy projects. Record each result you report:

  ```bash
  node H/cli.mjs analysis add --experiment <slug> --title "<what it shows>" \
    --file <record-root>/experiments/<slug>/analysis/<file> --summary "<one-paragraph takeaway: numbers, n, caveats>" \
    --run <slug>/<run> [--run <slug>/<run>]... [--supersedes <analysis-id>]
  ```

  Write only what the file shows. Pass `--supersedes` when a newer analysis replaces an older one. `context` lists the latest analyses; read them before redoing one.

- **Explain failures** from evidence: `run show <ref> --log-lines 50`, metrics, and config. Record the cause with `quality add` and propose the fix.
- **Status.** Aster shows an Experiment as Running while one of its Runs runs and as Analyzing once Runs have ended, until its brief says otherwise. When the stage changes for another reason, set it with `brief set --experiment <slug> --status planned|running|analyzing|concluded|abandoned`. Put the takeaway in an analysis and your report and ask the user to record the conclusion; once they do, the Experiment shows Concluded.
- The conclusion (`brief.conclusion`), finding decisions, and proposal decisions are the user's.

## Workbench handoff

When the user approves a `--needs-code` proposal and hands it to a Workbench coding chat from Aster, that chat receives the proposal. If you are that coding agent:

1. Read the proposal (`proposal list --experiment <slug>`) and `brief show --experiment <slug>`; implement the change it describes.
2. Launch with `run exec --experiment <slug>` and the proposal's command, changed only as the implementation requires, so the Run lands in the same Experiment with this code's provenance.
3. Record `proposal launched --id <proposal> --experiment <slug> --run <new ref>`.
4. Follow "When a Run ends" in `aster-runs`, then report back: what you changed, the Run reference, and its result. Leave the analysis and conclusion to the Experiment chat.

Never run `proposal handoff`; only the user hands work over, in Aster.

## Don't

- Do not edit code from an Experiment chat; propose with `--needs-code` instead.
- Do not run `proposal handoff`, `proposal decide` or set `brief.conclusion`; those are the person's.
- Do not write analysis claims the files do not show.

## Checklist

- [ ] The brief has question, primary metric and baseline before the first proposal.
- [ ] Each proposal names its exact `run exec` command and, when code changes, `--needs-code` with the change and its done-test.
- [ ] Each reported result has an `analysis add` record with n and caveats.
- [ ] After a Workbench launch, `proposal launched` names the new Run.

## Recovery

- The proposal command no longer matches the code: change only what the implementation requires and say so in the report.
- A failed Run: explain it from `run show <ref> --log-lines 50`, metrics and config; record the cause with `quality add` and propose the fix.
- Stop and ask the person when the Experiment's question has changed, or a conclusion is needed.
