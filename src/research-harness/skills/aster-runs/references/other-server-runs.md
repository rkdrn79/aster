---
summary: Send a Run to another server with run exec --on, by the person's relay or desktop; stop it with run cancel
when: the home server has no free GPUs, the person wants a Run placed on another server, or a Run must be stopped
triggers:
  commands:
    [
      'run\s+exec\b[^\n]*--on\b',
      '\bgpu\s+status\b[^\n]*--all\b',
      'remote-run\s+(?:plan|launch|cancel)\b',
      '\brun\s+cancel\b'
    ]
  paths: ['**/.aster/hosts.json', '**/hosts.json']
  prompt:
    [
      run on another server,
      run it on the other cluster,
      send the run to,
      no free gpus,
      gpus are full,
      place the run,
      run exec --on,
      gpu status --all,
      hosts.json,
      other server,
      awaiting the person's decision,
      placement card,
      register a mirror,
      mirror card,
      stop the run,
      cancel the run
    ]
  ko:
    [
      다른 서버에서 돌려,
      다른 클러스터,
      서버 옮겨서 실행,
      GPU가 꽉 찼,
      호스트 맵,
      다른 서버에서,
      배치 카드,
      실험을 돌릴 수 있어,
      미러 등록,
      런 취소
    ]
---

<!-- Original Aster text, written from the shipped `run exec --on` behaviour (harness, desktop service and placement card). -->

# Runs on another server

`run exec --on <server>` sends the same Run to another server. The Run record stays in the home project, so claims, quality checks and analyses keep working; its state, metrics, log and digest are copied back, and big files stay there as `path@<server>`.

## Why

Code, data and GPU hours move, so the person decides when the launch is big. The plan names its route. **Relay:** once the person registers a mirror of this project on the server (one card, approved once), Runs go through their own relay, also while their computer is off, and the server accepts only Runs of this project, inside the folder they approved. **Desktop:** with no mirror, the request goes through their connected Aster desktop; that is the fallback and needs the computer on. `hosts.json` is only a hint that fills in the mirror card.

## Do

1. **Choose a server.** `aster gpu status --all` lists every SSH server side by side: free GPUs of the total, jobs waiting in its SLURM queue, when your own pending job should start, and your budget. Quote the figures to the person.
2. **See the plan without starting anything:**
   ```bash
   node "$(aster research harness-path)" run exec --on <server> --gpus 4 --time 8:00:00 \
     [--data <dataset-id>]... --experiment <slug> --name "<what varies>" --dry-run -- <command>
   ```
   `--gpus N` (0 for CPU only) and `--time LIMIT` (minutes, `H:MM:SS` or `D-HH:MM:SS`) are required. The dry run prints the target, the route, the server comparison, the commit (plus a patch for a dirty tree), the datasets found or missing, and the checks on the server. Every ordinary `run exec` rule applies on top of the new flags.
3. **Launch** with the same command without `--dry-run`. Over 1 GPU or 2 hours the person decides first: the output says "Not started: waiting for the person's decision", Aster shows a placement card in the chat, and you **end the turn**.
4. **No mirror and no desktop:** the output says "Not started: <server> has no registered mirror for this project". Aster shows a card asking the person to register one; **end the turn**. A declined card is final: ask what they want instead.
5. **After the approval message**, run the same command again. An approval covers that exact code, command and place; a changed command needs a new card. If the desktop carried the Run and Aster also asked for a mirror, leave that card to the person.
6. **Wait without polling.** The launch prints a watch command. Create that watch, or run `aster research wait --run <exp>/<run>` in the background, then end the turn.
7. **To stop a Run**, only one you started or the person asked you to stop: `node "$(aster research harness-path)" run cancel --run <exp>/<run>`. It works at home, under SLURM and on another server, and the Run ends as cancelled once it stops; a watch on it fires then. Answers: `already-ended`, or `not-found` with the way to end a stale record (`run finish --status cancelled`).
8. **Afterwards** follow `aster-runs` as for any Run (organize, check, annotate). `aster research status` shows a `remote` block (server, phase, route) for the Run.

## Don't

- Never edit `hosts.json`: it is the person's server map. Ask them to add a server or a dataset path.
- Never `kill`, `scancel` or `ssh` to stop a Run, here or on another server; `run cancel` knows where it runs and refuses to touch a process that is not its harness.
- Never copy datasets, checkpoints or SSH keys to the server, and never take paths from memory; a missing dataset is the person's to place.
- Never poll or `tail` a remote Run, and never retry around a pending card.
- Do not use `--allow-dirty` without telling the person which files the patch carries; commit first when you can.

## Checklist

- [ ] `aster gpu status --all` read and quoted; one server chosen.
- [ ] `--dry-run` read (route included); "It would be sent." or the refusals handled.
- [ ] Card pending (placement or mirror): turn ended. Approved: the same command re-run once.
- [ ] A watch or background wait on the new Run exists; turn ended.

## Recovery

- **No `hosts.json`, or the server is not in it:** tell the person to add it (name, `base`, `datasets`, `env`); run at home meanwhile.
- **Unknown server:** use the name shown in Aster Compute; `aster gpu status --all` lists them.
- **Dirty tree** (`remote_dirty_tree`): commit, or pass `--allow-dirty` after saying which files go as a patch.
- **Preflight fails** on the server (environment, `import torch`, GPUs visible, free disk, dataset path): the plan names the check; ask the person to fix `hosts.json` or the server.
- **No desktop and no relay:** the request has no way to the server. Say the desktop must be connected or a mirror registered, and queue at home meanwhile.
- **The mirror was revoked:** the Run ends with the reason on the record. Tell the person; a new launch asks for a new mirror card.
- **The Run stops reporting:** `aster research status --run <exp>/<run>` once, then ask.
