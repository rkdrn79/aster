---
summary: Find the rank that differs in a DDP, FSDP, DeepSpeed or NCCL hang or timeout, then fix the collective mismatch.
when: Ranks are stuck, the log stops without an error, or NCCL reports a watchdog timeout or a collective timeout.
triggers:
  commands: ['NCCL_DEBUG|TORCH_DISTRIBUTED_DEBUG|py-spy\s+dump|NCCL_SOCKET_IFNAME']
  prompt:
    [
      nccl timeout,
      training hangs,
      all ranks stuck,
      ddp hang,
      find_unused_parameters,
      watchdog caught collective,
      deadlock,
      fsdp hang,
      nccl error,
      master port in use,
      hangs at step,
      watchdog,
      collective operation timeout,
      finished reduction,
      all_reduce,
      nccl_socket_ifname,
      every other rank,
      rank 0 runs eval
    ]
  ko:
    [
      학습이 멈췄어,
      행이 걸렸어,
      nccl 타임아웃,
      랭크가 멈춤,
      멀티 gpu 데드락,
      멀티 노드 학습이,
      시작하자마자 멈
    ]
---

<!-- Original Aster text. -->

# Distributed hangs and timeouts

A hang shows where ranks wait, not why. Find the rank that is somewhere else, then the line that put it there.

## Why

The NCCL timeout fires on the ranks that survived, minutes after the rank that caused it died or branched away. Reading only rank 0's stderr, or raising the timeout, blames the wrong thing.

## Do

1. Digest: `aster research log show --run <exp>/<run>` (state, last step logged, ids `cuda-error`, `killed`). Then `aster research log show --run <exp>/<run> --grep 'timeout|watchdog|NCCL|Traceback|Killed' --context 3`.
2. The earliest non-NCCL traceback across all ranks is the cause. Scan every rank's stderr, not the merged tail: per-rank files (for `torchrun`, `--log-dir <dir> --redirects 3 --tee 3`; verify with `torchrun --help`), then `rg -n -m1 Traceback <dir>` and compare timestamps. Watchdog and timeout lines come from the survivors. Look for a CUDA OOM on one rank or exit 137.
3. Stall rerun: `aster research watch --run <exp>/<run> --on 'stall:20'`. A `stall` wake-up says the log was quiet for 20 minutes, nothing more. Read the last lines: an eval, checkpoint save, `torch.compile` or cache build is quiet legitimately, so set the threshold above the longest such phase. If the last lines are step lines and per-rank step counters differ, it is a hang.
4. Where do ranks differ? On the compute node, inside the job allocation (not the login node): `py-spy dump --pid <pid>` for each rank's Python process (from the login node, `srun --jobid <id> --overlap -w <node> ...` reaches the allocation; verify the flags on the cluster). Rank A in `all_reduce` while B sits in the data loader, `eval` or `barrier` is a mismatch; identical stacks inside one collective point to a lost peer or the network. Recent PyTorch also has a flight recorder for collectives (`TORCH_NCCL_TRACE_BUFFER_SIZE`; verify the name for the installed version).
5. Rerun with louder logs, set in the job script and for this Run only: `NCCL_DEBUG=INFO` (with `NCCL_DEBUG_SUBSYS=INIT,NET` to cut volume), `TORCH_DISTRIBUTED_DEBUG=DETAIL` (reports mismatched collectives and unused parameters; slow), `TORCH_NCCL_ASYNC_ERROR_HANDLING=1` (abort on NCCL error instead of hanging), and a short `init_process_group(timeout=timedelta(minutes=10))` so the repro fails fast.
6. Match the cause:

- **Unused parameters (DDP error "Expected to have finished reduction").** Check: `DETAIL` lists the parameter names. Fix: Make every parameter receive a gradient; `find_unused_parameters=True` costs speed.
- **Rank-dependent branch around a collective.** Check: `py-spy` shows `if rank == 0` code in a collective or a DDP-wrapped forward. Fix: Run collectives on all ranks; evaluate with `model.module` or on every rank.
- **Different order, shape or count of collectives.** Check: `DETAIL` or the flight recorder. Fix: Same sequence on every rank; pad or gather to equal shapes.
- **Uneven batches or dataset lengths.** Check: Print `len(loader)` per rank. Fix: Equal shards, `drop_last=True`, or `torch.distributed.algorithms.Join` (verify).
- **FSDP save or resume.** Check: Rank 0 sits in `state_dict` while others moved on; a checkpoint saved at another world size or wrapping. Fix: A full `state_dict` is collective: call it on every rank (rank-0-only is a config option); resume with the same wrapping or a sharded-checkpoint loader.
- **Hung process still holds GPU memory.** Check: Next job OOMs on the same node; `ps -u $USER -o pid,etime,cmd` inside the job. Fix: Ask before killing; report the stale PID.
- **Master port in use.** Check: "Address already in use"; `ss -ltnp` shows the port. Fix: Derive the port from the job id, for example `MASTER_PORT=$((10000 + SLURM_JOB_ID % 20000))`.
- **Wrong network interface or blocked firewall.** Check: `NCCL_DEBUG=INFO` shows the transport chosen; `ip -br addr` lists interfaces. Fix: `NCCL_SOCKET_IFNAME=<iface>`; `NCCL_IB_DISABLE=1` only as a test.
- **A node died.** Check: `sacct -j <id> --format=JobID,State,ExitCode,NodeList` shows `NODE_FAIL`. Fix: Resubmit; name the node to the person.

7. Safe repro: the same script on one node with `torchrun --standalone --nproc_per_node=2` and a 64-sample dataset (uneven on purpose), as a Run through `node H/cli.mjs run exec` (`H` is the parent folder of the path `aster research harness-path` prints). Hangs on 2 GPUs: a code mismatch. Fine on 1 node, hangs on 2: network or interface.

## Don't

- Raise the NCCL timeout to hours; a hang then waits longer.
- Treat the last NCCL line as the cause.
- `scancel` or kill a job or process you did not start.
- Set NCCL variables in a shared module file, `~/.bashrc` or cluster-wide settings.
- Rerun the full world size unchanged "to see if it hangs again".

## Checklist

- [ ] Every rank's stderr scanned; the earliest non-NCCL traceback quoted, or none found.
- [ ] Per-rank stacks (`py-spy dump`) or step counters compared.
- [ ] Cause matched to a row, with the observation that showed it.
- [ ] Repro on a smaller world size, or the reason it is impossible.
- [ ] The fixed Run passes the step where the old one hung.

## Recovery

- No traceback on any rank and identical stacks: suspect the network; run the 2-GPU single-node repro, then the multi-node one with `NCCL_DEBUG=INFO`.
- The hang moves after a fix: collectives are still unequal somewhere; keep `DETAIL` on.
- Stop and ask the person before killing a job or process, `scancel` on anyone else's job, changing cluster-wide environment, or switching backend (gloo, other interface) on a Run that is in a comparison.
