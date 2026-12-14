---
summary: Same seed, different result. Rule out known knobs, then fingerprint every op twice and diff for the first divergence.
when: Two runs with the same seed and data give different loss or metrics, or a result is not bit-exact across layouts.
triggers:
  commands: ['use_deterministic_algorithms|CUBLAS_WORKSPACE_CONFIG|cudnn\.deterministic']
  prompt:
    [
      same seed different result,
      nondeterministic,
      not reproducible,
      runs diverge,
      bit exact,
      deterministic algorithms,
      first divergence,
      worker_init_fn,
      different loss every run,
      different loss after,
      first op,
      results still differ,
      differ run to run,
      use_deterministic_algorithms,
      cublas_workspace_config
    ]
  ko:
    [
      시드가 같은데 결과가 달라,
      재현이 안 돼,
      비결정적,
      결과가 매번 달라,
      재현성,
      시드 고정했는데,
      결과가 달라,
      4장이랑 8장
    ]
---

<!-- Adapted for Aster from NVIDIA/Megatron-LM skills/mcore-determinism-debug @4287861d (Apache-2.0, Zhiyu Li; modified for Aster, Megatron and TE specifics removed). The PyTorch knob table is Aster's own. -->

# Nondeterminism: find the first divergence

Two runs that should match do not. Rule out the cheap knobs, then locate the first op whose output differs while its inputs match.

## Why

The loss curve shows where a difference grew large enough to print, not where it began; the first differing bit usually sits many steps earlier. Debugging from the step where the curves split names the wrong site.

## Do

1. Check the pair is comparable: same seed, code (`code.patch`), data order, global batch, GPU type and count, library versions. Compare full-precision values from `metrics.jsonl`, not rounded console lines. A different GPU count or batch split changes the reduction order, so a tiny gap there is expected, not a bug.
2. Walk the knobs, one per Run, until two Runs agree:

- **Seeds**: `random`, `numpy`, `torch.manual_seed` (seeds CUDA too); `PYTHONHASHSEED` if string-set order matters.
- **`torch.use_deterministic_algorithms(True)`**: Raises on an op with no deterministic kernel. Use `warn_only=True` first: one run warns on the suspect ops.
- **`CUBLAS_WORKSPACE_CONFIG=:4096:8`**: Export before the process starts; the error above names it when missing.
- **cuDNN**: `torch.backends.cudnn.deterministic = True`, `benchmark = False` (benchmark picks kernels by timing).
- **DataLoader**: `generator=torch.Generator().manual_seed(s)` fixes shuffle order and worker base seeds; seed numpy and `random` inside `worker_init_fn` from `torch.initial_seed()`. Print each worker's first random number to verify. With `DistributedSampler` call `set_epoch`.
- **Atomics**: `scatter_add_`, `index_add_`, `index_put_(accumulate=True)`, embedding backward add in arrival order on GPU.
- **Layout**: World size, micro-batch split and all-reduce tree change the sum order; bf16 reductions turn that into visible gaps. Compare equal layouts only.
- **Flash attention**: Backward may use atomic adds; look for a deterministic option in the library or switch backend for the test (verify in its docs).

3. Still different: trace. Shrink to a tiny repro (few layers, 1 to 2 steps, one node), then run A and B with the same seed, data and config as two Runs through `node H/cli.mjs run exec` (`H` is the parent folder of the path `aster research harness-path` prints).
   - Per rank, write one JSONL record per module call (forward and backward hooks, plus the optimizer step; a `TorchDispatchMode` covers every ATen op): `{"id": "<name>:<occurrence>", "in": [digest...], "out": [digest...], "shape", "dtype"}`. The occurrence counter gives each record an identity that does not depend on arrival order.
   - Digest: `torch.hash_tensor` if present (verify with `hasattr`), else `sha256` of `t.detach().cpu().reshape(-1).contiguous().view(torch.uint8).numpy().tobytes()`. Never Python's `hash()`; `PYTHONHASHSEED` salts it per process.
   - Start the window at step 1, not at the step where the loss split. If steps 1 and 2 are clean, suspect state that accumulates: optimizer moments, a resume boundary, a periodic all-reduce.
   - Disable CUDA graphs and `torch.compile` for the op-level capture, and raise the process-group timeout.
4. Diff offline, aligned by `id`, never by position. Walk A in order. The first record with equal `in` and different `out` is the culprit. Different `in` means it received a bad value; walk back. A record with no counterpart means control flow diverged.
5. "First" is exact only within one rank; ranks share no clock. Per rank, a first divergence with matching inputs is an origin; with differing inputs it is a receiver (ignore it). Many ranks, same op: the op is nondeterministic. One rank: suspect reduction order or placement. Tracing a subset of ranks finds only origins in that subset.
6. Read the site with care. A divergence on a trivially deterministic op (view, add) means the producer above it is a kernel the tracer cannot see (custom CUDA, Triton, fused op): trace its inputs and outputs directly. `torch.empty`, in-flight async collectives and `non_blocking` host copies read as divergences and are not.
7. Name the mechanism: hold the site fixed and vary one axis over records you already hold (output dtype, layout, fused or not). The cell that diverges is the mechanism.
8. Prove the fix with a paired run: two Runs with the fix, two without, same seed and steps. The unfixed pair must diverge (else the repro is not live) and the fixed pair must match bit for bit over all steps. State the cost, and whether the fix removes the nondeterministic op or only steers around it (add a regression test then).

## Don't

- Form a theory before the first divergent record is in hand.
- Infer a mechanism from "flag X fixes it"; read what X changes, usually more than one thing.
- Report a first divergence without checking that its inputs matched.
- Conclude "deterministic" from a clean subset of ranks.
- Leave `warn_only=True` or tracing hooks in a Run that goes into a comparison.

## Checklist

- [ ] Pair comparable: seed, commit, data order, layout, versions.
- [ ] Each knob tried in its own named Run, with the result noted.
- [ ] Trace window starts at step 1; ids align across A and B.
- [ ] First divergent record has matching inputs, quoted with both digests.
- [ ] Fix proven by a paired run in which the unfixed pair diverged.

## Recovery

- No divergence found in the trace: the origin is outside the window or on an untraced rank; widen the steps or ranks before concluding.
- The traced pair matches but the untraced pair differs: tracing perturbed timing; use fewer hooks or digest on device.
- Stop and ask the person before enabling full deterministic mode for a Run in a published comparison (it changes throughput and sometimes results), or before changing library or driver versions to chase a kernel.
