---
summary: Repair git trouble safely - conflicts (including two agents' branches), bisect, history rewrites, stacks, lost commits.
when: A merge or rebase stops on conflicts, a bad commit must be found, history must be rewritten or recovered, or a branch is in a bad state.
triggers:
  commands:
    [
      '\bgit\s+(?:rebase|bisect|reflog|cherry-pick|merge|filter-repo|fsck\s+--lost-found|reset\s+--hard|push\s+(?:-f\b|--force))'
    ]
  prompt:
    [
      merge conflict,
      merge conflicts,
      rebase,
      resolve the conflict,
      conflict markers,
      bisect,
      which commit broke,
      squash the commits,
      force push,
      force-with-lease,
      reflog,
      lost commit,
      detached head,
      undo the last commit,
      stacked branches,
      two agents' branches,
      committed a secret,
      committed an api key,
      committed a token
    ]
  ko:
    [
      깃 꼬였,
      커밋이 사라졌,
      충돌 해결,
      머지 충돌,
      리베이스,
      강제 푸시,
      어느 커밋부터,
      브랜치가 꼬였,
      시크릿을 커밋,
      실수로 커밋,
      키를 커밋
    ]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-git-workflow and its git-repair-method note @2ab733f (MIT, (c) 2026 oh-my-hermes contributors) and NousResearch/hermes-agent optional-skills agent-merge-conflict-arbiter @7bd5e4f (MIT, (c) 2025 Nous Research). Rewritten for Aster; the metric bisect is Aster's own. -->

# Git repair

Name what is pushed, make a way back, change one thing at a time, report only what git printed.

## Why

Rewriting history that others fetched is their problem too. `git reset --hard` discards uncommitted work with no undo. A conflict "resolved" by picking the newer side drops the other change, and a regenerated file resolved by hand is wrong on both sides.

## Do

1. **Inventory first.** `git fetch`, then for each branch involved: local head, `origin/<branch>` head, match, ahead, behind or diverged, and whether others may have it (shared, open PR, CI run). Rewriting shared commits is a decision for everyone who has them.
2. **A way back before every rewrite.** `git status --porcelain`; keep dirty work with `git stash push -u` or a WIP commit on a side branch. `git branch backup/<name>-<date> <branch>`, or note `git reflog show <branch> -n 5`. Mid-rebase, `git rebase --abort` first. Recover with `git switch -C <branch> backup/<name>-<date>`.
3. **Conflicts.** Read both sides (`git diff --merge`, `git log --merge -p -- <file>`), and decide each hunk by what both changes were for, not by which is newer. Generated or counted files are never picked: take either side, finish, rerun the producer, commit its output. That covers lockfiles (fix the manifest, regenerate), notebook outputs, `metrics.jsonl`, results tables and counts pinned in two places. A rebase can conflict on the same hunk at every step; `git config rerere.enabled true` records the resolution, and the rebase still stops once to let you check and `git add`. Afterwards build and run the tests that cover the conflicted files.
4. **Two agents' branches.** Neither agent adjudicates its own conflict. Start a third worker (`aster orchestration worker-start`, see `aster-orchestration`) with the repo path, both branches and each side's stated intent. It writes one sentence of intent per side (PR body, task summary or commit messages; if none can be recovered, escalate), then classifies each hunk, not each file:
   - disjoint intent: combine both;
   - same question, different answer: pick one answer by the stated intents, never a hybrid, and list the question for a human to veto;
   - superseded premise: keep the surviving side and say why.
     It edits only conflicted regions, favours neither side, and hands back `file:lines - class - side kept - reason` for every hunk. Repeated conflicts on one file are a hotspot to split, not routine work.
5. **Bisect.** Confirm one good and one bad commit by running each. `git bisect run <cmd>` reads the exit code: 0 good, 125 skip, 128-255 abort, other 1-127 bad. Wrap the test so a build failure exits 125 and a missing tool exits 128 or more. Bisect in a clean tree or `git worktree add --detach ../bisect <bad>`. Record the first bad commit and the output at it and its parent, then `git bisect reset`. A flaky command bisects to noise: measure its rate and loop it inside the command until good is 0% and bad 100%.
6. **Bisect a metric.** For "which commit dropped val accuracy", the command is a seeded run on a tiny split that exits 1 when the metric is below a threshold set from the good commit's spread (see `aster-analysis`), 125 when the code does not run. Launch it through `run exec` so each step leaves a Run.
7. **Rewrite.** `git rebase -i <base>` (or `--autosquash`) rewrites every commit after the base; `git commit --amend` the last; `git revert <sha>` rewrites nothing. Push with `git push --force-with-lease=<branch>:<expected-sha> origin <branch>`; never a bare `--force`, and never force a shared default branch.
8. **Stacks.** Record each branch's old base before the base moves (`git rev-parse <base>`), then `git rebase --onto <new-base> <old-base> <branch>` bottom-up and push each with a lease. Never find the old base with `git merge-base` after the rewrite.
9. **Rescue.** Cherry-pick with `git cherry-pick -x <sha>` (`-m 1` for a merge). Commits on a detached HEAD need `git switch -c rescue/<name>` before leaving. A lost commit or deleted branch: `git reflog`, then `git branch rescue/<name> <sha>`; unreachable entries expire after about 30 days, and `git fsck --lost-found` lists dangling ones. Unpushed undo: `git reset --soft HEAD~1`; pushed: `git revert`.
10. **A committed secret:** rotate it first, because every clone keeps the history. Removing it from history is a separate decision for the person, done in a fresh clone with `git filter-repo`; do not improvise it.
11. **Shared checkouts.** Two sessions in one checkout share `HEAD`, so one `checkout` moves the other's next commit. Use one worktree per session, and finish or abort a rebase before removing its worktree. Repair another session's branch with `git update-ref`, never `reset --hard` inside its checkout.

## Don't

- Don't resolve a generated file by choosing a side.
- Don't force-push without a lease, or rewrite without a backup ref.

## Checklist

- [ ] Inventory taken after `git fetch`, and a backup ref before each rewrite
- [ ] Every push uses a lease; every conflict hunk has a one-line reason
- [ ] Build and tests run after resolving, with the output observed

## Recovery

- Remote state unknown: `git fetch` and inventory before touching anything.
- A rewrite went wrong: return to the backup ref or reflog entry before trying anything else.
- Intents tie, or one side's intent is lost: report back instead of guessing.
