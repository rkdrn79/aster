---
summary: Classify a CUDA or host OOM, do the memory arithmetic, measure leaks, and fix in order of cost.
when: A Run died with CUDA out of memory, exit 137, an OUT_OF_MEMORY job state, or memory grows step by step.
triggers:
  commands:
    [
      'PYTORCH_CUDA_ALLOC_CONF|memory_summary|max_memory_allocated|sacct\b.*MaxRSS|\baster\s+gpu\s+fit\b'
    ]
  prompt:
    [
      cuda out of memory,
      oom,
      out of memory,
      exit code 137,
      oom-kill,
      memory leak,
      gradient checkpointing,
      expandable_segments,
      kv cache memory,
      batch size too large,
      will a 13b,
      fit on one,
      do the arithmetic,
      exit 137,
      out_of_memory,
      memory grows
    ]
  ko: [메모리 부족, oom 났어, cuda 메모리, 메모리 누수, 배치 줄여야, 메모리가, 늘어나다가]
---

<!-- Original Aster text. -->

# OOM and memory

Classify the OOM first; the fix for a leak, for fragmentation and for a too-large batch differ.

## Why

The easy fixes (smaller batch, bf16, shorter sequences) change the experiment. Classifying first picks the cheapest fix, and recording the change keeps the Run comparable.

## Do

1. Read the digest: `aster research log show --run <exp>/<run>`. Id `oom` is a CUDA allocation failure; id `killed` with exit 137 or `oom-kill` is the host RAM limit. For host memory, `sacct -j <id> --format=JobID,State,MaxRSS,ReqMem` (state `OUT_OF_MEMORY`; read the `.batch` row, the parent row has no MaxRSS). A SLURM login node has no usable `nvidia-smi`; use the job's own output.
2. Read the CUDA message: "Tried to allocate X", total capacity, free, "allocated by PyTorch", "reserved by PyTorch but unallocated". Reserved-but-unallocated of 10 to 20% of capacity or more (heuristic) is fragmentation: `PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True`. Little free while PyTorch holds far less than capacity means another process on the GPU.
3. When did it fail? Step 0 or first eval: static size too big. After N steps: leak or growing sequence length. At eval: batch or generation cache. At checkpoint save: state gathered onto one device. On one rank only: that rank holds extra (eval, gather, logging on rank 0) or got the longest batch.
4. Do the arithmetic with `aster gpu fit` (offline, reads no GPU, exit 1 when the plan does not fit). Training: `aster gpu fit --mode train --model llama-3.1-8b --vram a100-80g --gpus 4 --batch 2 --seq 4096 --checkpointing full --optimizer adamw --shard zero2`. Without a preset give the shape: `--params-b 7 --layers 32 --heads 32 --kv-heads 8 --head-dim 128 --hidden 4096 --vocab 32000`. Serving or generation: `--batch <sequences> --seq <tokens> --dtype fp8 --kv-dtype fp8`. `--trainable-fraction 0.01` stands for LoRA. It prints GiB per GPU by part (weights, gradients, optimizer, activations, logits, KV cache), the GPUs needed at that VRAM, and the changes that fit; `--json` for scripts. Rules behind it, to sanity-check by hand: bf16 mixed Adam is about 16 bytes per param (112 GB for 7B); activations about 34 x seq x batch x hidden per layer without checkpointing, and flash attention drops the attention-score term; logits batch x seq x vocab x 4, kept twice; KV cache 2 x layers x kv_heads x head_dim x seq x batch x bytes.

Tensor parallel needs heads and kv_heads divisible by the TP size (the command says `invalid_tp_divisibility`; the FFN width must divide too, so verify it). It is an estimate and the real peak is higher. 5. Measure: `torch.cuda.reset_peak_memory_stats()`, one step, then print `torch.cuda.max_memory_allocated() / 2**30` and `torch.cuda.memory_summary(abbreviated=True)`. Peak at batch 1 and 2 gives the per-sample slope. A gap to the arithmetic is fragmentation or something unaccounted; for who allocated what, `torch.cuda.memory._record_memory_history()` plus a snapshot (verify in the PyTorch memory docs). 6. Leak: log `torch.cuda.memory_allocated()` every 10 steps. Growth per step is a leak; a plateau after 2 to 3 steps is allocator warm-up. Usual cause: tensors kept with their graph for logging (`total += loss` instead of `loss.item()` or `.detach()`), outputs appended to a list, `retain_graph=True`, a growing cache. 7. Fix in order of cost, one per Run:

1.  Smaller micro-batch plus gradient accumulation (effective batch unchanged; check the loss division).
2.  `expandable_segments:True` for fragmentation.
3.  Gradient checkpointing (about a third more compute).
4.  bf16 or fp16 autocast.
5.  8-bit or paged optimizer.
6.  ZeRO or FSDP sharding (ZeRO stage 1 shards optimizer state, 2 adds gradients, 3 adds weights; needs more GPUs and adds communication).
7.  Shorter sequences or crops.
8.  CPU or NVMe offload (slowest).
    Eval: `torch.no_grad()` or `inference_mode`, a smaller eval batch (results unchanged), a cap on generated tokens. Host RAM: fewer `num_workers`, no per-rank copy of the dataset, a larger `--mem` sized from `MaxRSS`.
9.  Rerun as a new Run through `node H/cli.mjs run exec` (`H` is the parent folder of the path `aster research harness-path` prints). A fix that changes effective batch, precision, optimizer or sequence length changes the experiment: tell the person, and put it in the Run name and config (for example `bs8-ga4-ckpt`).

## Don't

- Call `torch.cuda.empty_cache()` in the loop as a fix; it returns cached blocks and cannot lower real demand.
- Compare a Run whose batch, precision or length was cut with its baseline as if nothing changed.
- Read `nvidia-smi` on a login node or kill another person's GPU process.
- Delete checkpoints to free disk without asking.
- Fix an OOM at step 5000 with a smaller batch before checking for a leak.

## Checklist

- [ ] Digest class recorded: `oom` (CUDA) or `killed` (host), with the step it hit.
- [ ] `aster gpu fit` run, with the measured peak next to it.
- [ ] Leak check: memory at step 10 vs step 100 noted.
- [ ] Each fix tried in its own named Run.
- [ ] Any change to effective batch, precision or length is in the Run name and was told to the person.

## Recovery

- Arithmetic fits but the Run still OOMs: fragmentation or another process; set `expandable_segments:True`, then check that the node is otherwise idle in the job's own output.
- Fits at step 0 and fails later: treat as a leak; bisect by disabling logging, eval and caching, one per Run.
- Stop and ask the person before changing effective batch, precision or sequence length of a Run already in a comparison, before requesting a much larger allocation, or before deleting checkpoints.
