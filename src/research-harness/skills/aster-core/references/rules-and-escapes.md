---
summary: rules check, which agent rules exist, what a warn or deny means, and the escape comments that are allowed
when: a command or edit was blocked, warned or denied, or you want to know whether one is allowed before you run it
triggers:
  commands:
    [
      '(?:cli\.mjs|aster research)\s+rules\s+check\b',
      'aster:\s*allow-(?:launch|wait)',
      'ASTER_RULES_BACKSTOP'
    ]
  paths: ['**/sealed/**', '**/.sealed/**', '**/.aster/evaluator/**']
  prompt:
    [
      blocked by a rule,
      rule denied,
      rules check,
      agent-rules,
      allow-launch,
      allow-wait,
      sealed folder,
      hosts-file-write,
      the hook denied,
      hook warning,
      command is allowed
    ]
  ko: [규칙에 막혔, 훅이 거부, 규칙 확인, 봉인된 폴더, 경고가 떴, 막은 명령, 막힌 명령, 풀어야]
---

<!-- Original Aster text, from resources/agent-rules.yaml and the poll-guard behaviour. -->

# Rules and escapes

Aster enforces a few research rules with hooks (`aster agent-hook`) and re-checks them in harness commands for agents that run without hooks. Each rule is in `resources/agent-rules.yaml` (generated to `agent-rules.json`) and has a level.

## Why

A rule exists because a past mistake left results nobody could trace: training launched outside `run exec`, a number in the paper with no claim, a write into the held-out evaluation. When one blocks you, the message already holds the fix; working around it re-creates the mistake the rule was written for.

## Do

1. **Ask before you act when unsure:** `node H/cli.mjs rules check --command '<shell command>'` or `--path <file> [--content <text>]`. It names the rule and the fix and exits 1 on a deny. `run exec`, `writing check` and `verify --paper` run the same check themselves.
2. **Read the message and apply the fix text.** Levels: `shadow` records the hit silently, `warn` tells you and lets the action proceed (fix it anyway), `deny` refuses with the fix.
3. **The rules today:**

   - **`launch-outside-run-exec` (torchrun, accelerate launch, deepspeed, `python train.py`, `sbatch` of a train or eval script).** Level: warn, heading to deny. Fix: `run exec --preflight --experiment <slug> --name "..." -- <command>`; on SLURM `aster gpu submit --run "node H/cli.mjs run exec ... -- <command>"`.
   - **`manuscript-number-without-claim` (a result-like number written into a `.tex`).** Level: warn. Fix: `claim add --text "..." --run <exp>/<run> --metric <name>`; a number the paper's own tables state stays, with its source named.
   - **`unverified-result-words` (reproduced, significant, confirmed, state-of-the-art, 재현, 유의, 확인됨 written into a `.tex`).** Level: warn. Fix: `aster research evidence <exp>/<run>` (or `claim:<id>`); keep the word only for a `verified` Run or an `audited` claim, otherwise say the stage ("measured", "reported").
   - **`unverified-result-words-reply` (the same words in your closing reply).** Level: warn, checked when you stop: the hook keeps you working once, naming the word. Fix: the same stage check; say the stage in the reply instead of the word, then finish.
   - **`sealed-folder-write`, `sealed-folder-shell-write` (writes into `sealed`, `.sealed`, `.aster/evaluator`).** Level: deny. Fix: write into the Run's artifacts (`$ASTER_RUN_ARTIFACTS`) or `run attach-artifact`; only the person edits sealed content.
   - **`hosts-file-write`, `hosts-file-shell-write` (writes to `hosts.json` in the record root, the person's server map for `run exec --on`).** Level: deny. Fix: ask the person to edit it; say which server, base folder, dataset path or environment you need.
   - **`stop-with-unregistered-run` (you launched work outside `run exec`, no Run exists).** Level: warn, checked when you stop: the hook keeps you working once, listing the launches. Fix: `new-run` for the work, `run finish` from observed evidence.

4. **Escape comments, used only in the cases named:**
   - `# aster: allow-launch` on a command whose job script already calls `run exec` inside it.
   - `# aster: allow-wait` for one deliberate status check while debugging, never for waiting.
   - `# aster: full-output` lets one command's output through untrimmed.
   - `ASTER_RULES_BACKSTOP=0` turns off the harness commands' own re-check; the person sets it, not you.
5. **Repeated denies.** The third time the same rule denies the same call in a session, the hook stops repeating the message, tells the person, and asks you to stop retrying and ask how to proceed. Change the approach before that.
6. **Sealed folders** hold held-out data, frozen scorers and final numbers. Read them freely; never write. Outputs go to the Run's artifacts folder. `hosts.json` is the same kind of file: read it, never write it.

## Don't

- Do not rename a script, split a command or wrap it in `bash -c` to slip past a pattern. The intent is what counts, and the Stop check notices unregistered work.
- Do not add an escape comment to get an unrelated command through, and never to a deny rule on a sealed folder.
- Do not edit `agent-rules.yaml` or the generated JSON to make a block go away; changing rules is the person's decision.
- Do not treat a warn as noise: the manuscript-number warn is the moment to run `claim add`.

## Checklist

- [ ] For an unfamiliar command, `rules check` said ok before you ran it.
- [ ] A warn was fixed (claim added, launch wrapped), not skipped.
- [ ] No escape comment was used without its case.
- [ ] Nothing was written into a sealed folder.

## Recovery

- Denied launch: rerun through `run exec` with the printed fix; if the job script already calls `run exec`, add `# aster: allow-launch` to that one command.
- Denied wait or poll: create a watch (`aster research watch --run <exp>/<run> --on exit`), end your turn.
- Warned number: `claim add` it now, or remove the number from the paper; do not leave it.
- A rule seems wrong (false positive): say which command and which rule, and carry on with the sanctioned path.
- Stop and ask the person when the only way forward is a sealed write, a rule change, or `ASTER_RULES_BACKSTOP=0`.
