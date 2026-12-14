---
summary: Decision tree for nan or inf loss, divergence, spikes, plateaus, AMP, LR, clipping, eval mode and data bugs.
when: A Run's loss is nan or inf, blows up, spikes, sits flat, or looks wrong from the first step.
triggers:
  commands:
    ['(?:cli\.mjs|aster research)\s+watch\b.*\bnan\b', '(?:grep|rg)\s[^\n|;&]*\b[Nn]a[Nn]\b']
  prompt:
    [
      loss is nan,
      nan loss,
      inf loss,
      loss diverged,
      loss spike,
      loss plateau,
      gradscaler,
      grad norm spike,
      loss not decreasing,
      initial loss,
      loss=nan
    ]
  ko: [loss가 nan, 발산, 손실이 튀, 학습이 안 돼, 그래디언트 폭발]
---

<!-- Original Aster text; the smoke-probe idea (lr=0, one GPU, synthetic data) is from fcakyon/labrat debug. -->

# Training failure tree

`H` is the parent folder of the path `aster research harness-path` prints; reruns use `node H/cli.mjs run exec`.

## Why

A NaN hunt that changes LR, precision and data in one rerun learns nothing.

## Do

1. Read the digest: `aster research log show --run <exp>/<run>`. Note the state, last metrics per split, and the `nan` hit: its count and the line numbers of the first and last hit. Then `aster research log show --run <exp>/<run> --grep 'nan|inf|overflow|skipp|grad_norm' --context 3`. The `nan` hit can be a bare token, so open the first hit line before believing it.
2. Turn the first hit line into a step and read the 50 steps before it: did `grad_norm` climb first, did the LR just peak, did a skipped-step message appear?
3. Pick the row. Run its check as a short Run (`--name smoke-<what>`), change one thing, compare. Rerun with a watch: `aster research watch --run <exp>/<run> --on nan,stall:30`.

- **nan in the first steps.** Cheapest check: One batch, forward only: `torch.isfinite` on inputs, logits, loss. Then 20 steps under `torch.autograd.set_detect_anomaly(True)`, which names the op behind the first nan in backward (slow; repro only). Fix: Non-finite input: data (last row). Finite input, bad loss: `log(0)`, `sqrt(0)`, divide by a zero std, a fully masked softmax row, mean over zero unmasked tokens (all labels `-100`). Add eps or clamp, keep one valid key per row.
- **Initial loss far from ln(K).** Cheapest check: Print loss at step 0. K classes: ln 10 = 2.30, ln 1000 = 6.91; LM: ln(vocab), 10.4 for 32k. Fix: Far above: large logits at init, unscaled inputs. Far below: label leak or shifted targets.
- **Loss will not fall.** Cheapest check: Overfit 8 to 32 samples for 300 steps (no augmentation, no dropout, constant LR). It should reach near 0. Fix: If it cannot, the bug is wiring, not tuning: parameters missing from the optimizer (compare `sum(p.numel())` over its groups with the trainable count), `requires_grad=False`, a `detach`, `zero_grad` after `backward`, loss on the wrong tensor.
- **nan or spike, cause unknown.** Cheapest check: Smoke probes. `lr=0`: loss should stay put; nan anyway means data, forward or loss, not the optimizer. One GPU: fine on 1 but not on N points to DDP or NCCL. Constant or synthetic batch: fine there points to the data path. Fix: Go to the row the probe points to.
- **Spike after thousands of fine steps.** Cheapest check: Log the pre-clip norm that `clip_grad_norm_` returns, every step. It usually rises before the loss. Save the sample ids of the first bad step, restore the checkpoint just before it, and replay that batch alone. Fix: Replay spikes alone: bad sample (outlier, empty label, extreme length), drop or fix it. Replay is fine: optimizer state or LR; lower peak LR or lengthen warmup, one at a time; for large LMs a lower Adam beta2 (0.95) is common.
- **LR looks wrong.** Cheapest check: Log `optimizer.param_groups[0]['lr']` every step and compare with the intended schedule. Fix: `scheduler.step()` per epoch vs per step; per micro-batch instead of per optimizer step under accumulation (schedule runs accum times too fast); total steps wrong in cosine; resume resets the scheduler.
- **fp16 inf or many skipped steps.** Cheapest check: Log `scaler.get_scale()` every 100 steps. A drop between two reads means a skipped step. The warning "lr_scheduler.step() before optimizer.step()" also marks one. A few skips at the start are normal (the scale halves from 65536). Fix: Scale falling toward 1: real inf in the gradients, not a scaling issue; use the first row. Else try bf16 where supported. Call `scaler.unscale_(optimizer)` before clipping.
- **bf16 plateau, train and eval disagree.** Cheapest check: Run one batch with autocast on and off. A relative loss gap above about 1e-2 is a heuristic flag. Fix: Keep fp32 master weights (an update below about 0.4% of the weight rounds away in bf16 weights); reduce and accumulate the loss in fp32.
- **Clipping hides the problem.** Cheapest check: Log the fraction of steps with norm above `max_norm`. Fix: Above 20 to 30% for long (heuristic): clipping is acting as the LR; lower the LR. `clip_grad_norm_(..., error_if_nonfinite=True)` stops at the first non-finite norm.
- **Accumulation changes the result.** Cheapest check: Same fixed batch, accum=1 vs accum=4: gradient norms should agree to about 1e-3 relative in fp32. Fix: Divide each micro-loss by the accumulation count; with variable-length LM batches divide by total tokens in the window, not the mean of micro-batch means.
- **Val is noisy or differs at step 0.** Cheapest check: Evaluate one batch twice; eval outputs should match. Fix: `model.eval()` for evaluation and `model.train()` after; dropout left on; BatchNorm running stats from tiny batches.
- **Looks fine, metric is bad.** Cheapest check: Decode one batch back to text or an image and look. Histogram the labels. Rank the end-of-epoch per-sample loss; the worst 20 are often mislabelled or corrupt. Fix: Train and eval must share tokenizer, special tokens, padding side, normalisation, RGB vs BGR, 0-255 vs 0-1. Use `shuffle=True` (and `set_epoch` with `DistributedSampler`); sorted data gives a sawtooth loss.

## Don't

- Change LR, precision, data and seed in one rerun.
- Clip harder or add `nan_to_num` to silence the log; that is a mask.
- Take the spike's step as the origin when the norm rose earlier, or skip the one-batch overfit.

## Checklist

- [ ] Digest read; first `nan` line and its step recorded.
- [ ] Initial loss compared with ln(K).
- [ ] One-batch overfit result recorded (reaches near 0, or not).
- [ ] LR and pre-clip norm logged per step in the failing Run.
- [ ] Each smoke probe is its own Run, named for what it isolates.
- [ ] The fix changed one thing and a new Run shows the symptom gone.

## Recovery

- Probes pass but the full Run fails: the trigger needs scale; replay from the checkpoint before the first bad step.
- No small-scale repro: keep the failing config, add logging (norm, LR, scale, batch ids), and do not guess a fix.
- Stop and ask the person when the fix changes precision, effective batch, LR schedule or data of a Run already in a comparison or paper, or when dropping bad samples changes the training set.
