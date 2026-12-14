---
summary: Resolve the harness path, the .aster layout, linking a chat to an Experiment, starting a project, the Library
when: you start a project, cannot find the harness, record into an Experiment, or add a paper to the Library
triggers:
  commands:
    [
      '(?:cli\.mjs|aster research)\s+(?:init|experiment|context|validate|library\s+add|harness-path|brief\s+set)\b'
    ]
  paths: ['**/.aster/project.json', '**/research/project.json']
  prompt:
    [
      new research project,
      set up research,
      aster layout,
      harness path,
      link to experiment,
      library add,
      empty repo,
      first experiment,
      to the project library,
      library as,
      closest prior method
    ]
  ko:
    [
      새 연구 프로젝트,
      연구 프로젝트 시작,
      하니스 경로,
      라이브러리에 추가,
      실험 연결,
      연결하는,
      연결해,
      채팅을,
      experiment에 연결
    ]
---

<!-- Original Aster text, moved from the track skill (Experiments, Before planning, This conversation and the Experiment, Papers for the Library) and the retired aster-research-start. -->

# Records, layout and the harness path

## Why

Agents that guess the harness path, or write `run.json` and `claims.json` by hand, leave state Aster cannot read or that a later check rejects. The CLI is the only writer.

## Do

1. **Find H.** `aster research harness-path` prints the version-matched absolute path to `cli.mjs`; `H` is its parent. Without `aster` on PATH, try `"$ORCA_CLI_COMMAND" research harness-path`; in a checkout of Aster's source, H is `src/research-harness`. An installed skill's folder is never H (it has no `cli.mjs`).
2. Run commands from anywhere inside the project: `--project` defaults to the nearest ancestor with `.aster/project.json` (or an older `research/project.json`). `--json` prints `{"ok":true,...}` or `{"ok":false,"error":{"code","message"}}` with exit 1. `node H/cli.mjs --help` lists every command.
3. **SSH host Aster manages.** `aster` in an Aster terminal (also `$ORCA_CLI_COMMAND`) is the CLI of Aster's runtime on that host and prints a harness path on that host. With no `node`, or one older than 20, use the `node` path from `aster research harness-path --json`. If it says this CLI has no bundled harness, the host runtime predates it: tell the person to update Aster on the desktop and reconnect the host; write no records by hand meanwhile.
4. **Layout.**

   - **`.aster/project.json`**: path map (no Experiment or Run list).
   - **`.aster/experiments/<slug>/experiment.json`**: the brief: question, metric, baseline, splits.
   - **`.aster/experiments/<slug>/runs/<id>/`**: `run.json`, `train.log`, `metrics.jsonl`, `digest.json`, `summary.json`, `artifacts/`.
   - **`.aster/experiments/<slug>/`**: `quality.jsonl`, `proposals.jsonl`, `ratings.jsonl`, `analysis.jsonl`, `loop.jsonl`.
   - **`.aster/claims.json`, `.aster/plans/`, `.aster/figures/`, `.aster/library/`**: claims, plans, figures, papers.
   - **`.aster/local/`, `.aster/cache/`**: device-bound and generated state; git-ignored.

   Code, datasets, checkpoints and an existing manuscript stay where they are. `paper/` is only the default for a project with no manuscript.

5. **This conversation and the Experiment.** No command attaches a chat to an Experiment and none is needed. Harness commands record the agent from the environment Aster gives its terminals (`ORCA_AGENT_SESSION_ID`, `ORCA_TERMINAL_HANDLE`, `ORCA_PANE_KEY`), so a Run from `run exec` or a `proposal add` names this chat, proposal decisions arrive here, and `aster research watch --notify self` wakes it. Aster lists the chat under an Experiment when it starts you from there; otherwise the person picks **Link to Experiment** in the chat menu. Pass `--experiment <slug>` and say which Experiment you record into.
6. **Before planning,** read `node H/cli.mjs context`. **Experiments:** one Experiment groups attempts that answer the same question; reuse a slug that fits, and run `experiment --name "<name>"` only for a distinct question (never one per chat, seed or Run).
7. **Start a new project.** Inspect the root for `.aster/project.json`, `research/project.json`, a main `.tex`, `.bib` and a papers folder. If set up, read `context` and `validate`. If it holds substantial unorganized results, `aster-research-adopt` (user-invoked) maps them deliberately.
   - New project: `node H/cli.mjs init --project <root>`; add `--manuscript`, `--bibliography`, `--papers` with project-relative paths for existing files. `init` creates only missing files and never moves code or data; show the person the paths it chose, and name the candidates if several manuscripts exist.
   - One Experiment per concrete question: `experiment --name "<question or method>"`, then `brief set --experiment <slug> --question "..." --primary-metric accuracy:maximize:validation [--dataset-id <id>]`. Leave unknown metric, split, revision, baseline and evaluator revision unset; never invent them.
   - `validate`, then `preflight --experiment <slug> --json`; report its blockers and warnings as missing research decisions. Setup can finish before the first Run is ready.
8. **Papers for the Library.** When a paper matters (a baseline, the closest prior method, one the person asks about), ask Aster to keep it:
   ```bash
   node H/cli.mjs library add --arxiv 2410.12345 --why "closest prior method"
   node H/cli.mjs library add --doi 10.1145/3292500.3330701
   node H/cli.mjs library add --title "<title>" --authors "<first author> et al." --year 2024
   ```
   Aster asks the person in this chat, or adds the paper with metadata and PDF at once when they chose that. Papers you link or cite in a reply are offered the same way.

## Don't

- Do not download PDFs or edit the Library's files yourself.
- Do not run training merely to populate the catalog; do not move or delete sources, checkpoints or datasets as part of setup; do not create branches or push unless asked.
- Do not create a second copy of an existing paper, or run `init` when the person is not beginning research work.
- Run `validate` after changing the catalog and repair only issues your changes caused; Aster imports valid Experiments and Runs automatically.

## Checklist

- [ ] `harness-path` printed a path and `node H/cli.mjs --help` runs.
- [ ] The Experiment slug is named in your message to the person.
- [ ] `validate` passes, or the failures are not yours and are reported.
- [ ] Unknown brief fields are unset, not guessed.

## Recovery

- `harness-path` fails or the harness is missing: update Aster on the desktop, reconnect the host, retry once.
- `validate` fails on records you did not touch: report the paths; do not repair them.
- Several plausible manuscripts or Experiments match: list them with paths and ask the person which to use.
- Stop and ask the person when the layout is `research/` and a task needs `.aster/` features (they choose to run `migrate --dry-run`), or when records exist on another host you cannot reach.
