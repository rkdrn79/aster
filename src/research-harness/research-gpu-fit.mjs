// Source: ported from oh-my-hermes `omh-inference-serving/toolkit/scripts/vram_kv_calc.py`
// (MIT, (c) 2026 oh-my-hermes contributors; see THIRD_PARTY_NOTICES.md). The inference side keeps its
// arithmetic, dtype table, tensor-parallel divisibility check and verdict thresholds, now per GPU.
// Training memory (gradients, optimizer states, activations with checkpointing) is added here, using
// the per-layer activation estimate of Korthikanti et al. 2022, "Reducing Activation Recomputation in
// Large Transformer Models".
//
// Offline arithmetic only: nothing here probes a GPU. An estimate says what to try first, never
// that a run will fit; a launch that logs peak memory is the evidence.

import { GPU_PRESETS, MODEL_PRESETS } from './research-gpu-fit-presets.mjs'

export { GPU_PRESETS, MODEL_PRESETS }

export const GPU_FIT_SCHEMA = 'aster_gpu_fit/v1'
export const GIB = 1024 ** 3

/** Effective bytes per parameter, quantization scales included (OMH's table). */
export const WEIGHT_BYTES_PER_PARAM = Object.freeze({
  fp32: 4,
  fp16: 2,
  bf16: 2,
  fp8: 1.05,
  int8: 1.05,
  q8_0: 1.06,
  awq4: 0.56,
  gptq4: 0.56,
  int4: 0.56,
  q4_k_m: 0.59,
  q5_k_m: 0.7,
  q6_k: 0.82
})
export const KV_BYTES_PER_ELEMENT = Object.freeze({ fp16: 2, bf16: 2, fp8: 1, int8: 1 })
export const TRAIN_DTYPES = Object.freeze(['fp32', 'bf16', 'fp16'])
/** Bytes of optimizer state per trainable parameter, before the fp32 master copy mixed precision adds. */
export const OPTIMIZER_STATE_BYTES = Object.freeze({ adamw: 8, adamw8bit: 2, sgd: 4 })
/** ZeRO / FSDP stage: 1 shards optimizer states, 2 adds gradients, 3 adds the weights. */
export const SHARD_STAGES = Object.freeze({ none: 0, zero1: 1, zero2: 2, zero3: 3, fsdp: 3 })
export const CHECKPOINTING_MODES = Object.freeze(['none', 'flash', 'full'])

const MASTER_COPY_BYTES = 4
const LOGIT_BYTES = 4 * 2
const MAX_GPUS_SEARCHED = 1024
const TIGHT_HEADROOM_FRACTION = 0.08
const MAX_SEQ_SEARCHED = 2 ** 24

export class GpuFitInputError extends Error {}

function fail(message) {
  throw new GpuFitInputError(message)
}

function positive(value, name, { integer = false } = {}) {
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0 || (integer && !Number.isInteger(number))) {
    fail(`${name} must be a positive ${integer ? 'whole ' : ''}number`)
  }
  return number
}

function oneOf(value, allowed, name) {
  const list = Array.isArray(allowed) ? allowed : Object.keys(allowed)
  if (!list.includes(value)) {
    fail(`${name} must be one of: ${list.join(', ')}`)
  }
  return value
}

function pick(raw, preset, key) {
  return raw[key] ?? preset?.[key]
}

/** The VRAM in GiB from a number or a GPU name such as "a100-80g". */
export function parseVram(value) {
  if (typeof value === 'string' && value.toLowerCase() in GPU_PRESETS) {
    return GPU_PRESETS[value.toLowerCase()]
  }
  const number = Number(value)
  if (!Number.isFinite(number) || number <= 0) {
    fail(`vram must be a number of GiB or one of: ${Object.keys(GPU_PRESETS).join(', ')}`)
  }
  return number
}

/**
 * Checks the input and fills what it leaves out: the preset's shape, then the defaults (inference
 * 8 sequences of 8192, training 1 sequence of 2048). Explicit values always beat the preset.
 */
export function resolveGpuFitInput(raw) {
  const mode = oneOf(raw.mode ?? 'inference', ['inference', 'train'], 'mode')
  const modelName = raw.model === undefined ? null : String(raw.model).toLowerCase()
  if (modelName && !(modelName in MODEL_PRESETS)) {
    fail(`model must be one of: ${Object.keys(MODEL_PRESETS).join(', ')} (or give the shape)`)
  }
  const preset = modelName ? MODEL_PRESETS[modelName] : null
  const need = (key, label) => {
    const value = pick(raw, preset, key)
    if (value === undefined) {
      fail(`${label} is required without --model`)
    }
    return value
  }
  const heads = positive(need('heads', 'heads'), 'heads', { integer: true })
  const headDim = positive(need('headDim', 'head-dim'), 'head-dim', { integer: true })
  const dtype = oneOf(raw.dtype ?? 'bf16', WEIGHT_BYTES_PER_PARAM, 'dtype')
  if (mode === 'train' && !TRAIN_DTYPES.includes(dtype)) {
    fail(
      `training dtype must be one of: ${TRAIN_DTYPES.join(', ')} (quantized training is not modelled)`
    )
  }
  const input = {
    mode,
    model: modelName,
    paramsB: positive(need('paramsB', 'params-b'), 'params-b'),
    layers: positive(need('layers', 'layers'), 'layers', { integer: true }),
    heads,
    kvHeads: positive(pick(raw, preset, 'kvHeads') ?? heads, 'kv-heads', { integer: true }),
    headDim,
    hidden: positive(pick(raw, preset, 'hidden') ?? heads * headDim, 'hidden', { integer: true }),
    vocab:
      pick(raw, preset, 'vocab') === undefined
        ? 0
        : positive(pick(raw, preset, 'vocab'), 'vocab', { integer: true }),
    dtype,
    kvDtype: oneOf(raw.kvDtype ?? 'bf16', KV_BYTES_PER_ELEMENT, 'kv-dtype'),
    batch: positive(raw.batch ?? (mode === 'train' ? 1 : 8), 'batch', { integer: true }),
    seq: positive(raw.seq ?? (mode === 'train' ? 2048 : 8192), 'seq', { integer: true }),
    vramGiB: parseVram(raw.vram ?? fail('vram is required (GiB, or a GPU name)')),
    gpus: positive(raw.gpus ?? 1, 'gpus', { integer: true }),
    utilization: Number(raw.utilization ?? 0.9),
    overheadGiB: Number(raw.overheadGiB ?? 2.5),
    checkpointing: oneOf(raw.checkpointing ?? 'flash', CHECKPOINTING_MODES, 'checkpointing'),
    optimizer: oneOf(raw.optimizer ?? 'adamw', OPTIMIZER_STATE_BYTES, 'optimizer'),
    shard: oneOf(raw.shard ?? 'none', SHARD_STAGES, 'shard'),
    trainableFraction: Number(raw.trainableFraction ?? 1)
  }
  if (input.kvHeads > input.heads) {
    fail('kv-heads cannot exceed heads')
  }
  if (!(input.utilization >= 0.1 && input.utilization <= 1)) {
    fail('utilization must be between 0.1 and 1')
  }
  if (!(input.overheadGiB >= 0)) {
    fail('overhead-gib must be 0 or more')
  }
  if (!(input.trainableFraction > 0 && input.trainableFraction <= 1)) {
    fail('trainable-fraction must be above 0 and at most 1')
  }
  return input
}

/** Per-layer activation bytes kept for backward at 16-bit, scaled for fp32 (Korthikanti et al.). */
function activationBytes(input) {
  const { seq, batch, hidden, heads, layers, checkpointing } = input
  const scale = input.dtype === 'fp32' ? 2 : 1
  const linear = seq * batch * hidden * 34 * scale
  const scores = 5 * heads * seq * seq * batch * scale
  if (checkpointing === 'full') {
    // Only each layer's input is kept; one layer is rebuilt at a time while backward runs.
    return layers * (seq * batch * hidden * 2 * scale) + linear
  }
  return layers * (linear + (checkpointing === 'none' ? scores : 0))
}

/** Tensor-parallel degree n needs whole heads per GPU, and kv heads that split or replicate evenly. */
function divisibleBy(input, gpus) {
  return input.heads % gpus === 0 && (input.kvHeads % gpus === 0 || gpus % input.kvHeads === 0)
}

/** Bytes per GPU, by part, for `gpus` GPUs. Inference shards across them (tensor parallel); training
 *  shards by `shard` (data parallel, ZeRO / FSDP). */
function bytesPerGpu(input, gpus) {
  const params = input.paramsB * 1e9
  const overhead = input.overheadGiB * GIB
  if (input.mode === 'inference') {
    const kvPerSeq =
      2 *
      input.layers *
      input.kvHeads *
      input.headDim *
      KV_BYTES_PER_ELEMENT[input.kvDtype] *
      input.seq
    return {
      weights: (params * WEIGHT_BYTES_PER_PARAM[input.dtype]) / gpus,
      kvCache: (kvPerSeq * input.batch) / Math.min(gpus, input.kvHeads),
      overhead
    }
  }
  const stage = SHARD_STAGES[input.shard]
  const dtypeBytes = WEIGHT_BYTES_PER_PARAM[input.dtype]
  const trainable = params * input.trainableFraction
  const master = input.dtype === 'fp32' ? 0 : MASTER_COPY_BYTES
  return {
    weights: (params * dtypeBytes) / (stage >= 3 ? gpus : 1),
    gradients: (trainable * dtypeBytes) / (stage >= 2 ? gpus : 1),
    optimizer:
      (trainable * (OPTIMIZER_STATE_BYTES[input.optimizer] + master)) / (stage >= 1 ? gpus : 1),
    activations: activationBytes(input),
    logits: input.batch * input.seq * input.vocab * LOGIT_BYTES,
    overhead
  }
}

function verdictFor(valid, headroom, usable) {
  if (!valid) {
    return 'invalid_tp_divisibility'
  }
  if (headroom < 0) {
    return 'oom_likely'
  }
  return headroom < TIGHT_HEADROOM_FRACTION * usable ? 'tight_headroom' : 'fits'
}

/** The memory picture for `gpus` GPUs, in bytes. */
export function evaluate(input, gpus = input.gpus) {
  const parts = bytesPerGpu(input, gpus)
  const total = Object.values(parts).reduce((sum, bytes) => sum + bytes, 0)
  const usable = input.vramGiB * GIB * input.utilization
  const valid = input.mode === 'train' || divisibleBy(input, gpus)
  const headroom = usable - total
  return { parts, total, usable, headroom, valid, verdict: verdictFor(valid, headroom, usable) }
}

const fitsAt = (input, gpus) => {
  const picture = evaluate(input, gpus)
  return picture.valid && picture.headroom >= 0
}

/** The fewest GPUs at which the plan fits, or null when no count up to 1024 does. */
export function minGpusToFit(input) {
  for (let gpus = 1; gpus <= MAX_GPUS_SEARCHED; gpus += 1) {
    if (fitsAt(input, gpus)) {
      return gpus
    }
  }
  return null
}

/** Most sequences (inference) or micro-batch rows (training) that fit, with everything else as given. */
export function maxBatchToFit(input) {
  const one = evaluate({ ...input, batch: 1 }, input.gpus)
  const two = evaluate({ ...input, batch: 2 }, input.gpus)
  const perRow = two.total - one.total
  const fixed = one.total - perRow
  if (perRow <= 0) {
    return null
  }
  return Math.max(0, Math.floor((one.usable - fixed) / perRow))
}

/** Longest sequence that fits with everything else as given; 0 when not even one token does. */
export function maxSeqToFit(input) {
  if (!fitsAt({ ...input, seq: 1 }, input.gpus)) {
    return 0
  }
  let low = 1
  let high = MAX_SEQ_SEARCHED
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (fitsAt({ ...input, seq: middle }, input.gpus)) {
      low = middle
    } else {
      high = middle - 1
    }
  }
  return low
}

const gib = (bytes) => Math.round((bytes / GIB) * 1000) / 1000

/** Each change to try, in the order a person would, as { change, flags, patch }. */
function candidateChanges(input) {
  const out = []
  const add = (change, flags, patch) => out.push({ change, flags, patch })
  if (input.mode === 'inference') {
    const gpus = minGpusToFit(input)
    if (gpus !== null && gpus > input.gpus) {
      add(`Split the model over ${gpus} GPUs (tensor parallel)`, `--gpus ${gpus}`, { gpus })
    }
    if (KV_BYTES_PER_ELEMENT[input.kvDtype] > 1) {
      add('Keep the KV cache in 8 bits', '--kv-dtype fp8', { kvDtype: 'fp8' })
    }
    for (const dtype of ['fp8', 'awq4']) {
      if (WEIGHT_BYTES_PER_PARAM[dtype] < WEIGHT_BYTES_PER_PARAM[input.dtype]) {
        add(`Load the weights as ${dtype}`, `--dtype ${dtype}`, { dtype })
      }
    }
    const batch = maxBatchToFit(input)
    if (batch !== null && batch >= 1 && batch < input.batch) {
      add(`Serve ${batch} sequences at once`, `--batch ${batch}`, { batch })
    }
    const seq = maxSeqToFit(input)
    if (seq >= 1 && seq < input.seq) {
      add(`Cap the context at ${seq} tokens`, `--seq ${seq}`, { seq })
    }
    return out
  }
  if (input.dtype === 'fp32') {
    add('Train in bf16 with a fp32 master copy', '--dtype bf16', { dtype: 'bf16' })
  }
  if (input.checkpointing !== 'full') {
    add('Recompute activations in backward (gradient checkpointing)', '--checkpointing full', {
      checkpointing: 'full'
    })
  }
  const batch = maxBatchToFit(input)
  if (batch !== null && batch >= 1 && batch < input.batch) {
    add(
      `Use a micro-batch of ${batch} per GPU (raise gradient accumulation to keep the batch)`,
      `--batch ${batch}`,
      { batch }
    )
  }
  if (input.optimizer === 'adamw') {
    add('Use an 8-bit optimizer', '--optimizer adamw8bit', { optimizer: 'adamw8bit' })
  }
  if (input.gpus > 1) {
    for (const shard of ['zero1', 'zero2', 'zero3']) {
      if (SHARD_STAGES[shard] > SHARD_STAGES[input.shard]) {
        add(
          `Shard states over ${input.gpus} GPUs (${shard === 'zero3' ? 'ZeRO-3 / FSDP' : `ZeRO-${SHARD_STAGES[shard]}`})`,
          `--shard ${shard}`,
          { shard }
        )
      }
    }
  }
  if (input.shard !== 'none') {
    const gpus = minGpusToFit(input)
    if (gpus !== null && gpus > input.gpus) {
      add(`Use ${gpus} GPUs with the same sharding`, `--gpus ${gpus}`, { gpus })
    }
  }
  const seq = maxSeqToFit(input)
  if (seq >= 1 && seq < input.seq) {
    add(`Train on sequences of ${seq} tokens`, `--seq ${seq}`, { seq })
  }
  if (input.trainableFraction === 1) {
    add('Train adapters only (LoRA, about 1% of the parameters)', '--trainable-fraction 0.01', {
      trainableFraction: 0.01
    })
  }
  return out
}

/**
 * What to change so the plan fits: each single change that does it alone and, when none does, the
 * changes applied one after another until it fits.
 */
export function suggestChanges(input) {
  const candidates = candidateChanges(input).map((entry) => {
    const picture = evaluate({ ...input, ...entry.patch }, entry.patch.gpus ?? input.gpus)
    return { ...entry, fits: picture.valid && picture.headroom >= 0, perGpuGiB: gib(picture.total) }
  })
  const single = candidates
    .filter((entry) => entry.fits)
    .map(({ change, flags, perGpuGiB }) => ({ change, flags, perGpuGiB, fits: true }))
  if (single.length > 0) {
    return single
  }
  let current = input
  const applied = []
  for (const entry of candidates) {
    current = { ...current, ...entry.patch }
    applied.push(entry)
    if (fitsAt(current, current.gpus)) {
      break
    }
  }
  if (!fitsAt(current, current.gpus)) {
    return []
  }
  const together = (steps) => steps.reduce((plan, step) => ({ ...plan, ...step.patch }), input)
  // Why prune: the greedy walk adds steps in order, and an early one may no longer be needed.
  const needed = applied.filter(
    (step) =>
      !fitsAt(
        together(applied.filter((other) => other !== step)),
        together(applied.filter((other) => other !== step)).gpus
      )
  )
  const plan = together(needed)
  return [
    {
      change: needed.map((step) => step.change).join(', then '),
      flags: needed.map((step) => step.flags).join(' '),
      perGpuGiB: gib(evaluate(plan, plan.gpus).total),
      fits: true
    }
  ]
}

const PART_ORDER = [
  'weights',
  'gradients',
  'optimizer',
  'activations',
  'logits',
  'kvCache',
  'overhead'
]

export const GPU_FIT_CLAIM_BOUNDARY =
  'calculated_estimate_not_observed_gpu_run: offline arithmetic only. It does not probe GPUs, and the real peak (allocator fragmentation, framework buffers, a longer final batch) is higher; log peak memory in the first run.'

/** The whole answer for one plan: GiB per GPU by part, the verdict, GPUs needed and what to change. */
export function calculateGpuFit(raw) {
  const input = resolveGpuFitInput(raw)
  const picture = evaluate(input)
  const perGpuGiB = Object.fromEntries(
    PART_ORDER.filter((part) => part in picture.parts).map((part) => [
      part,
      gib(picture.parts[part])
    ])
  )
  perGpuGiB.total = gib(picture.total)
  const result = {
    schema: GPU_FIT_SCHEMA,
    mode: input.mode,
    inputs: input,
    perGpuGiB,
    usableGiBPerGpu: gib(picture.usable),
    headroomGiB: gib(picture.headroom),
    verdict: picture.verdict,
    fits: picture.valid && picture.headroom >= 0,
    gpusNeeded: minGpusToFit(input),
    maxBatchAtThisPlan: maxBatchToFit(input),
    suggestions: picture.verdict === 'fits' ? [] : suggestChanges(input),
    claim_boundary: GPU_FIT_CLAIM_BOUNDARY
  }
  if (input.mode === 'train') {
    result.gpusNeededByShard = Object.fromEntries(
      ['none', 'zero1', 'zero2', 'zero3'].map((shard) => [shard, minGpusToFit({ ...input, shard })])
    )
  } else {
    result.parallelism = {
      tp: input.gpus,
      attentionHeadsDivisible: input.heads % input.gpus === 0,
      kvHeadsDivisibleOrReplicated:
        input.kvHeads % input.gpus === 0 || input.gpus % input.kvHeads === 0
    }
  }
  return result
}

const VERDICT_TEXT = {
  fits: 'fits',
  tight_headroom: 'fits, tight headroom',
  oom_likely: 'out of memory likely',
  invalid_tp_divisibility: 'the GPU count does not divide the heads'
}

const PART_LABEL = {
  weights: 'weights',
  gradients: 'gradients',
  optimizer: 'optimizer',
  activations: 'activations',
  logits: 'logits',
  kvCache: 'KV cache',
  overhead: 'overhead'
}

export function describeGpuFit(result) {
  const { inputs: input, perGpuGiB } = result
  const modelLabel = input.model ?? `${input.paramsB}B`
  const plan =
    input.mode === 'train'
      ? `Training ${modelLabel} in ${input.dtype} with ${input.optimizer}, ${input.batch} x ${input.seq} tokens per GPU, checkpointing ${input.checkpointing}, shard ${input.shard}`
      : `Serving ${modelLabel} in ${input.dtype}, KV ${input.kvDtype}, ${input.batch} sequences of ${input.seq} tokens`
  const parts = PART_ORDER.filter((part) => part in perGpuGiB).map(
    (part) => `${PART_LABEL[part]} ${perGpuGiB[part].toFixed(1)}`
  )
  const lines = [
    `${plan}, on ${input.gpus} x ${input.vramGiB} GiB GPU${input.gpus === 1 ? '' : 's'}`,
    `Per GPU (GiB): ${parts.join(' · ')} = ${perGpuGiB.total.toFixed(1)} of ${result.usableGiBPerGpu.toFixed(1)} usable (${input.vramGiB} x ${input.utilization})`,
    `Headroom ${result.headroomGiB.toFixed(1)} GiB: ${VERDICT_TEXT[result.verdict]}`
  ]
  lines.push(
    result.gpusNeeded === null
      ? 'GPUs needed: no count up to 1024 fits this plan as set; what is left per GPU does not shrink with more GPUs'
      : `GPUs needed at ${input.vramGiB} GiB: ${result.gpusNeeded}`
  )
  if (result.gpusNeededByShard) {
    lines.push(
      `By sharding: ${Object.entries(result.gpusNeededByShard)
        .map(([shard, gpus]) => `${shard} ${gpus ?? 'never'}`)
        .join(' · ')}`
    )
  }
  if (result.suggestions.length > 0) {
    lines.push('To fit, change one of:')
    for (const entry of result.suggestions) {
      lines.push(`  ${entry.change}: ${entry.flags} (${entry.perGpuGiB.toFixed(1)} GiB per GPU)`)
    }
  } else if (result.verdict !== 'fits') {
    lines.push(
      'No combination of the usual changes fits; use more or larger GPUs, or a smaller model.'
    )
  }
  lines.push('Estimate only: check peak memory in the first real run.')
  return lines.join('\n')
}
