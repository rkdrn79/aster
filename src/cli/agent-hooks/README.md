# Agent hook runtime (Claude)

Aster's own Claude hooks: one dispatcher that answers Claude (the status hook in
`src/main/claude/hook-script.ts` only reports to Aster, and the sh poll guard stays separate).

## How it runs

- `~/.orca/agent-hooks/aster-agent-hook.sh <Event>` is the managed settings entry, written by
  `ClaudeHookService` beside the status hook on every host it installs to: the local home,
  account profile folders (`configDir`), SSH hosts and WSL guests (SFTP). Claude ≥ 2.1.282, POSIX
  only. Bookkeeping: `src/main/claude/agent-hook-runtime-settings.ts`.
- The wrapper exits neutrally (`{}`, or nothing for PreCompact) outside Aster sessions
  (`ORCA_PANE_KEY`, `ORCA_AGENT_SESSION_ID`, `ORCA_TERMINAL_HANDLE`), when every family of the
  event is switched off, or when no runtime is found. Otherwise it runs
  `aster-agent-hook.cjs` (this folder, bundled by `pnpm generate:agent-hook-bundle`) on
  `ASTER_AGENT_HOOK_NODE` (Electron as Node on the desktop, orcad's Node on a server) or `node`.
- `dispatcher.ts` parses stdin, runs the enabled handlers in order, merges their answers and
  fails open on any error. Per-session memory and saved outputs live in
  `~/.cache/aster/agent-hooks/sessions/<session>/` (pruned after 7 days).
- Token saving switches map to `ASTER_AGENT_HOOKS` (families that are on): `compaction`, `trim`,
  `reread`, `loop`, `hints` (skill references), `rules`. The repeat detectors and the auto-watch
  nudge sit under `loop`; deny escalation, the run tracker and the Stop rule under `rules`. The
  family map per event is `AGENT_HOOK_EVENT_FAMILIES` (`src/shared/agent-hook-runtime-events.ts`):
  Stop is `rules`, and PostToolUse also carries `rules` (tracking) and UserPromptSubmit `loop`
  (history reset).

## Handlers

| Handler              | Event                                                | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| brief-injection      | SessionStart compact, resume                         | `additionalContext` from `aster research state brief --max-chars 9000`; nothing when the command fails or is missing                                                                                                                                                                                                                                                                                                                                                           |
| prompt-journal       | UserPromptSubmit                                     | remembers the last request for PreCompact                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| compact-instructions | PreCompact                                           | plain-text summary rules: keep IDs, claims, brief path, last request; drop logs and file bodies                                                                                                                                                                                                                                                                                                                                                                                |
| output-trim          | PostToolUse                                          | Bash, Grep and log-file Read over ~4 KB: head, tail, error lines and the saved full output (`updatedToolOutput`, same shape)                                                                                                                                                                                                                                                                                                                                                   |
| reread-guard         | Pre/PostToolUse, SessionStart                        | an unchanged file already read whole gets "unchanged since your read at …"; no permission decision, the next identical read passes, compaction and /clear reset it                                                                                                                                                                                                                                                                                                             |
| loop-guard           | PostToolUseFailure, PostToolUse, UserPromptSubmit    | third identical failure: one redirect; fourth: notice to the person (`/agent-hook/notice`). Successful repeats too (Hermes `tool_guardrails.py` thresholds): the same call with the same result (notice at the 3rd, steer at the 5th, notice to the person at the 8th), an A-B-A-B cycle of 2 to 4 calls with the same results, and a side-effecting call (a write, a subagent, an MCP action) that keeps succeeding. Status polls are exempt. A new prompt clears the history |
| skill-references     | UserPromptSubmit, PostToolUse(Failure), SessionStart | the skill reference that fits: file read or edited, harness command and its `--kind`/`--section`, then the person's words (trigger phrases, then BM25 with Hangul bigrams); body on high confidence, one-line pointer with an absolute path on medium; re-injected after compaction; see below                                                                                                                                                                                 |
| agent-rules          | PreToolUse, Stop                                     | `agent-rules.json`: deny (reason with fix), warn (context), shadow (`rules-shadow.jsonl`). The third deny of the same call by the same rule in a session drops the fix, steers the agent to stop and ask, and raises one `rule-escalation` notice. On Stop it runs the rules that name a check: `stop-with-unregistered-run` blocks once (`{"decision":"block"}`)                                                                                                              |
| run-tracker          | PreToolUse, PostToolUse                              | remembers, per session, the Runs registered (`run exec`, `new-run`, counted at PreToolUse) and the launches that ran outside `run exec` (PostToolUse, found with the patterns of `launch-outside-run-exec`) for the Stop rule; answers nothing                                                                                                                                                                                                                                 |
| auto-watch           | PostToolUse                                          | the second unchanged result of one job or Run status read (`squeue`/`sacct`/`scontrol show job`, `research status --run`, `tail` of a Run or SLURM log; timestamps and elapsed columns ignored) adds the exact `aster research wait --job <id>` (or `--run`) with `run_in_background: true`, `research watch … --on exit`, and "end your turn"; again once at the fourth; off with the "Block job polling" setting                                                             |

`routing.json`, the text of every routed reference and `agent-rules.json` are embedded at
generation time (`pnpm generate:agent-hook-bundle`). `ASTER_AGENT_HOOK_ROUTING_FILE`,
`ASTER_AGENT_HOOK_REFERENCES_DIR` (a folder of `<skill>/references/<name>.md`) and
`ASTER_AGENT_HOOK_RULES_FILE` override them for testing. Rules may also name `match.content`, a
regex over the text a write adds.

## Loop guard, escalation and watch follow-ups

- **Source.** Thresholds and wording come from Hermes Agent `agent/tool_guardrails.py` (MIT):
  notice at the 3rd identical call or cycle lap, steer at the 5th, `_STALL_GUARD_MAX_CYCLE_PERIOD` 4,
  history 64; `handlers/guardrail-text.ts` holds them. The auto-watch idea is Hermes
  `tools/process_registry_wait_policy.py` (second unchanged poll). Notices in `THIRD_PARTY_NOTICES.md`.
- **What a hook can do.** It speaks after the call ran, so a repeat gets a context note, never a
  refusal; only a rule's deny is a refusal, and the escalation keeps refusing the same call with a
  short steer.
- **Notices to the person.** `loop-guard` (4th identical failure), `loop-repeat` (8th identical
  success) and `rule-escalation` (3rd deny) go to `/agent-hook/notice`; the main process titles
  them in the person's language (`src/main/agent-hooks/agent-hook-notice-delivery.ts`).
- **State.** Per session in `state.json`: `denials`, `launches`, `registeredRuns`,
  `flaggedLaunches`, `watches`; per scope `repeats`. Nothing runs in the background and nothing is
  started on the agent's behalf.

## Skill references (`handlers/skill-references.ts`, `skill-routing/`)

Deterministic, no model call. `routing.json` comes from `routing.yaml` (skill-level entries) and
each reference's frontmatter (`summary`, `when`, `triggers.{commands,paths,kinds,prompt,ko}`).

- **Stages.** PostToolUse/PostToolUseFailure: `kind` (`--kind`, `--section`, `figures kit
  examples <name>`) > `path` (glob over the file read or edited, or `cat`/`tail` of one file) >
  `command` (regex). UserPromptSubmit: trigger phrases (English whole words, Korean substrings),
  then BM25 (OMH constants: k1 1.2, b 0.75, field weights name 3 / triggers 2 / situation 2 /
  hint 1, floor 5, two anchors or one anchor at 10, anchor document frequency at most 8; Korean
  syllable bigrams without the "줘" ending and filler bigrams).
- **Stand-down.** Small talk and acknowledgements; short factual questions (keyword hits give a
  pointer only); a message that names a skill (`/aster-x`, `$aster-x`) gets no BM25 and no
  pointer to that skill. `aster-context` blocks are removed before matching and can only add +2 to
  a candidate that already matched.
- **Ladder.** High confidence (an action, or a clear keyword winner) sends the reference text
  (frontmatter removed, at most 7,000 characters) with a one-line factual header; medium sends a
  one-line pointer: the installed file's absolute path (`$CLAUDE_CONFIG_DIR` or `~/.claude`, or
  `~/.agents` for Codex), else `aster skills get <skill> --reference <name>`. Skill-level entries
  only ever get a pointer. At most one body and two pointers per hook string (9,000 characters),
  two bodies and 14,000 characters per turn.
- **Dedupe.** Per context scope, keyed by reference, content hash and compaction epoch. SessionStart
  `compact` and `clear` bump the epoch; `compact` re-sends the latest body and points at the rest;
  `resume` (which replays saved hook text) gets pointers only. Codex bumps the epoch every turn.
- **Log.** `sessions/<id>/skill-routing.jsonl`: `{at, event, stage, ref, reason_code, confidence,
  margin, action, epoch}`; never prompt text.
- **Eval.** `node config/scripts/run-skill-trigger-evals.mjs --mode references [--strict]` scores
  per-reference fixtures with this router; `node config/scripts/skill-delivery-e2e.mjs` runs the
  10-action delivery check (replay, or `--claude` on Haiku).

## Not covered

- Windows hosts (the wrapper is sh; the poll guard has the same limit).
- Stop: only the `stop-with-unregistered-run` check. A failed or interrupted launch does not count
  as one (nothing was measured), a launch by a subagent counts for the session, and a command run
  through a wrapper the launch patterns do not know is not seen. `stop_hook_active` is honoured
  centrally in the dispatcher, so the hook never blocks twice in a row.
- Context fraction: hooks do not receive it, so "trim harder at 60%" is not applied here; the
  thresholds live in `CLAUDE_CONTEXT_POLICY` (`src/shared/claude-token-saving.ts`).
- Codex: only skill references are wired. Aster's managed Codex hook script (POSIX) pipes
  UserPromptSubmit, PostToolUse and SessionStart through this runtime with
  `ASTER_AGENT_HOOK_AGENT=codex`, which runs the skill-references handler alone, points at
  `~/.agents/skills` and re-delivers per turn. It needs the runtime files, which the Claude install
  writes; a host with Codex and no Claude gets explicit `$aster-x` calls and pointers only. Not
  verified against a live Codex yet; Windows Codex hooks are not chained. Brief injection,
  trimming, the re-read guard and deny rules stay Claude-only. Codex has no compaction
  SessionStart, so the per-turn epoch stands in.
- Gemini: no hooks are chained. Its `BeforeAgent` and `AfterTool` accept `additionalContext` and
  could run the same handler; it never fires SessionStart on compression. Until then it gets
  explicit "Activate the aster-x skill." calls and the installed `~/.agents/skills`.
- Pi: pointers only (no hook route); the installed `~/.agents/skills` and `/skill:aster-x` calls.
