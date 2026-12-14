---
summary: Write or update AGENTS.md and CLAUDE.md - verified commands, generated-file map, costed pitfalls, no drift.
when: A repo's agent instruction file is being created, updated or reviewed, or an agent keeps making the same repo-specific mistake.
triggers:
  paths:
    [
      '**/AGENTS.md',
      '**/AGENTS.override.md',
      '**/CLAUDE.md',
      '**/GEMINI.md',
      '**/.cursorrules',
      '**/.cursor/rules/**',
      '**/.github/copilot-instructions.md'
    ]
  prompt:
    [
      agents.md,
      claude.md,
      gemini.md,
      copilot-instructions,
      .cursorrules,
      cursor rules,
      instruction file,
      instructions file,
      agent instructions,
      update our claude.md,
      write an agents.md,
      set up agents.md,
      keeps making the same mistake
    ]
  ko: [에이전트 지침, 에이전트 지침 파일, 지침 파일, claude.md 정리, agents.md 정리, 규칙 파일 써줘]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-agent-instructions and its instruction-file-method note @2ab733f (MIT, (c) 2026 oh-my-hermes contributors). Rewritten for Aster; the research items are Aster's own. -->

# Agent instruction files

The file every agent reads first should hold what an agent cannot work out from the code, and every command in it should have been run.

## Why

A wrong command, a stale count or a line number that moved sends every later session the wrong way, and it is paid for in every session's context. Text that restates the code drifts from it.

## Do

1. **Inventory first.** List every instruction file and who reads it: `AGENTS.md` (Codex and most agents; a nested file applies to its directory and the closest one wins), `CLAUDE.md` (Claude Code; it can import the shared file with an `@AGENTS.md` line), `GEMINI.md`, `.cursor/rules/*.mdc` and `.cursorrules`, `.github/copilot-instructions.md`. Keep one source of text and point the others at it so they cannot disagree. Note any `AGENTS.override.md`: it replaces the file beside it for the tools that honour it.
2. **A marked region.** Put generated text between `<!-- aster:agent-instructions:begin -->` and `<!-- aster:agent-instructions:end -->`. Replace only what is between them; hand-written text outside stays byte for byte. If the markers are missing, insert them once around the new section and touch nothing else. If a hand-written section already states a command, do not repeat it: link it or ask the owner which copy stays.
3. **Section order.**
   - Build and test: the exact commands, each marked `verified (exit 0, <date>)` after you ran it, or `unverified`, with the environment they need (a venv, a service, a toolchain file).
   - Generated files: each with its source, the regenerate command and the gate that checks it. Say "never hand-edit" once, here.
   - Gates: which checks are byte-exact, and which fail on a count someone must re-derive.
   - Pitfalls: symptom, cause and what it cost, so a scar reads differently from a preference.
   - Conventions the code cannot show: branch names, commit trailers, the language of text.
4. **Research repos** add: how the environment is activated (`conda activate`, `source .venv/bin/activate`), where datasets live (the variable that holds the path, not the path to a private disk), SLURM account and partition names, the rule that runs go through `run exec`, which splits are read-only, and the seed convention.
5. **Keep a line only if** an agent could not infer it from the code, tests or docs, or the project depends on the specific workflow. Routine advice ("write clear names", "run the tests") costs context in every session and changes nothing.
6. **Never write** a test total, a count of anything, a line number, or a value the code already states; write the command that derives it or the symbol that locates it. Never put in a secret, a token or a private hostname; name the variable that holds it.
7. **Size.** Aim for well under 200 lines; Build and test and Gates come first, long pitfall text moves to a linked document. A session that runs long re-reads the file from the default branch before relying on it.
8. **Report** what you ran, what stayed unverified, and which lines you refused to write and why.

## Don't

- Don't write outside the markers.
- Don't mark a command verified from memory.
- Don't copy the README into the file.

## Checklist

- [ ] Every instruction file and its reader listed
- [ ] Each command verified by a run or marked unverified
- [ ] Only the marked region changed
- [ ] No counts, line numbers or values the code states
- [ ] Each generated file has source, command and gate

## Recovery

- A command cannot run here: write it as unverified with what would verify it.
- No markers and the file is long: insert the pair once and ask before moving any existing text.
