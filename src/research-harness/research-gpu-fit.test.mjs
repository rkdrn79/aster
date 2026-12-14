import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GIB,
  GpuFitInputError,
  calculateGpuFit,
  describeGpuFit,
  evaluate,
  maxBatchToFit,
  maxSeqToFit,
  minGpusToFit,
  resolveGpuFitInput
} from './research-gpu-fit.mjs'

const close = (actual, expected, message) =>
  assert.ok(
    Math.abs(actual - expected) < 0.001,
    `${message ?? ''} ${actual} is not near ${expected}`
  )

// A 7B model with the Llama-2 shape, so the sums below can be done by hand.
const SEVEN_B = {
  paramsB: 7,
  layers: 32,
  hidden: 4096,
  heads: 32,
  kvHeads: 32,
  headDim: 128,
  vram: 80
}

// Serving: 8e9 bf16 params = 16e9 B; KV 2*32*8*128*2 = 131072 B/token = 1 GiB per 8192-token sequence.
const SERVE_8B = {
  paramsB: 8,
  layers: 32,
  heads: 32,
  kvHeads: 8,
  headDim: 128,
  seq: 8192,
  batch: 8,
  vram: 80
}

test('inference: weights, KV cache and overhead on one GPU, as vram_kv_calc.py sums them', () => {
  const picture = evaluate(resolveGpuFitInput(SERVE_8B))
  assert.equal(picture.parts.weights, 16e9)
  assert.equal(picture.parts.kvCache, 8 * GIB)
  assert.equal(picture.parts.overhead, 2.5 * GIB)
  const result = calculateGpuFit(SERVE_8B)
  close(result.perGpuGiB.weights, 14.901)
  close(result.perGpuGiB.kvCache, 8)
  close(result.perGpuGiB.total, 25.401)
  close(result.usableGiBPerGpu, 72)
  close(result.headroomGiB, 46.599)
  assert.equal(result.verdict, 'fits')
  assert.equal(result.gpusNeeded, 1)
  assert.deepEqual(result.suggestions, [])
  // (72 - 14.901 - 2.5) GiB of KV room over 1 GiB per sequence.
  assert.equal(result.maxBatchAtThisPlan, 54)
})

test('inference: a 70B model needs two 80 GiB GPUs, and the KV cache splits over the kv heads', () => {
  const plan = {
    model: 'llama-3.1-70b',
    seq: 8192,
    batch: 1,
    vram: 80,
    gpus: 2
  }
  const result = calculateGpuFit(plan)
  // 70.554e9 x 2 B / 2 GPUs = 65.709 GiB; KV 2*80*8*128*2 B x 8192 = 2.5 GiB, half per GPU.
  close(result.perGpuGiB.weights, 65.709)
  close(result.perGpuGiB.kvCache, 1.25)
  close(result.perGpuGiB.total, 69.459)
  assert.equal(result.verdict, 'tight_headroom')
  assert.equal(calculateGpuFit({ ...plan, gpus: 1 }).gpusNeeded, 2)
  assert.equal(calculateGpuFit({ ...plan, gpus: 1 }).verdict, 'oom_likely')
})

test('inference: KV is replicated, not split, once the GPUs outnumber the kv heads', () => {
  const picture = evaluate(resolveGpuFitInput({ ...SERVE_8B, gpus: 16, batch: 1 }))
  // 8 kv heads: 16 GPUs hold 8 shards, so each GPU keeps 1 GiB / 8.
  assert.equal(picture.parts.kvCache, GIB / 8)
  assert.equal(picture.valid, true)
})

test('inference: a GPU count that does not divide the heads is invalid, not a fit', () => {
  const result = calculateGpuFit({ ...SERVE_8B, gpus: 3 })
  assert.equal(result.verdict, 'invalid_tp_divisibility')
  assert.equal(result.fits, false)
  assert.equal(result.parallelism.attentionHeadsDivisible, false)
  // 24 GiB cards: 1 GPU needs 25.4 GiB, 2 GPUs need 7.45 + 4 + 2.5 = 13.95 GiB.
  assert.equal(minGpusToFit(resolveGpuFitInput({ ...SERVE_8B, vram: 24 })), 2)
})

test('inference: what to change when the cache does not fit', () => {
  const result = calculateGpuFit({ ...SERVE_8B, batch: 64, vram: 24 })
  // 14.9 GiB of weights leave 21.6 - 14.9 - 2.5 = 4.2 GiB for 64 GiB of KV.
  assert.equal(result.verdict, 'oom_likely')
  const flags = result.suggestions.map((entry) => entry.flags)
  assert.ok(flags.includes('--batch 4'), flags.join('|'))
  assert.ok(result.suggestions.every((entry) => entry.fits && entry.perGpuGiB <= 21.6))
  // 4.199 GiB of room over 64 sequences x 128 KiB per token = 537 tokens.
  assert.equal(maxSeqToFit(resolveGpuFitInput({ ...SERVE_8B, batch: 64, vram: 24 })), 537)
})

test('training: 16 bytes of weights, gradients and Adam states per parameter in bf16', () => {
  const picture = evaluate(resolveGpuFitInput({ ...SEVEN_B, mode: 'train' }))
  assert.equal(picture.parts.weights, 14e9)
  assert.equal(picture.parts.gradients, 14e9)
  // fp32 master copy 4 + two fp32 moments 8 = 12 B per parameter.
  assert.equal(picture.parts.optimizer, 84e9)
  // 32 layers x 34 x seq 2048 x hidden 4096 x batch 1 = 8.5 GiB without the quadratic term.
  assert.equal(picture.parts.activations, 8.5 * GIB)
  const result = calculateGpuFit({ ...SEVEN_B, mode: 'train' })
  close(result.perGpuGiB.total, 104.308 + 8.5 + 2.5)
  assert.equal(result.verdict, 'oom_likely')
  assert.equal(result.gpusNeeded, null)
})

test('training: the attention-scores term, and full checkpointing', () => {
  const none = evaluate(resolveGpuFitInput({ ...SEVEN_B, mode: 'train', checkpointing: 'none' }))
  // 5 x 32 heads x 2048^2 x 1 per layer x 32 layers = 20 GiB more.
  assert.equal(none.parts.activations, 28.5 * GIB)
  const full = evaluate(resolveGpuFitInput({ ...SEVEN_B, mode: 'train', checkpointing: 'full' }))
  // 32 layer inputs of 2 x 2048 x 4096 B, and one layer's 34 x 2048 x 4096 B rebuilt in backward.
  assert.equal(full.parts.activations, 822083584)
})

test('training: fp32 keeps no master copy and doubles the activation bytes', () => {
  const picture = evaluate(
    resolveGpuFitInput({
      mode: 'train',
      paramsB: 1,
      layers: 12,
      hidden: 768,
      heads: 12,
      headDim: 64,
      dtype: 'fp32',
      batch: 2,
      seq: 1024,
      vram: 80
    })
  )
  assert.equal(picture.parts.weights, 4e9)
  assert.equal(picture.parts.gradients, 4e9)
  assert.equal(picture.parts.optimizer, 8e9)
  // 34 x 2 (fp32) x 1024 x 2 x 768 B per layer x 12 layers.
  assert.equal(picture.parts.activations, 1283457024)
})

test('training: logits are counted from the vocabulary, twice in fp32', () => {
  const picture = evaluate(
    resolveGpuFitInput({ model: 'gpt2', mode: 'train', batch: 2, seq: 1024, vram: 24 })
  )
  assert.equal(picture.parts.logits, 2 * 1024 * 50257 * 8)
})

test('training: sharding divides the states, in the order ZeRO-1, 2, 3', () => {
  const base = resolveGpuFitInput({ ...SEVEN_B, mode: 'train', gpus: 8 })
  assert.equal(evaluate({ ...base, shard: 'zero1' }).parts.optimizer, 84e9 / 8)
  assert.equal(evaluate({ ...base, shard: 'zero1' }).parts.gradients, 14e9)
  assert.equal(evaluate({ ...base, shard: 'zero2' }).parts.gradients, 14e9 / 8)
  assert.equal(evaluate({ ...base, shard: 'zero2' }).parts.weights, 14e9)
  assert.equal(evaluate({ ...base, shard: 'zero3' }).parts.weights, 14e9 / 8)
  assert.equal(evaluate({ ...base, shard: 'fsdp' }).parts.weights, 14e9 / 8)
  // 62 GiB budget after activations (8.5) and overhead (2.5) on a 72 GiB usable card.
  const result = calculateGpuFit({ ...SEVEN_B, mode: 'train' })
  assert.deepEqual(result.gpusNeededByShard, { none: null, zero1: 3, zero2: 2, zero3: 2 })
})

test('training: adapters and an 8-bit optimizer shrink the trainable states', () => {
  const lora = evaluate(resolveGpuFitInput({ ...SEVEN_B, mode: 'train', trainableFraction: 0.01 }))
  assert.equal(lora.parts.weights, 14e9)
  assert.equal(lora.parts.gradients, 14e9 * 0.01)
  assert.equal(lora.parts.optimizer, 7e9 * 0.01 * 12)
  const eight = evaluate(resolveGpuFitInput({ ...SEVEN_B, mode: 'train', optimizer: 'adamw8bit' }))
  assert.equal(eight.parts.optimizer, 7e9 * (2 + 4))
})

test('training: the single changes that fit, and a combination when none does alone', () => {
  const single = calculateGpuFit({ ...SEVEN_B, mode: 'train' })
  assert.deepEqual(
    single.suggestions.map((entry) => entry.flags),
    ['--trainable-fraction 0.01']
  )
  // On a 24 GiB card even adapters alone leave 13.95 + 8.5 + 2.5 GiB; checkpointing is also needed.
  const together = calculateGpuFit({ ...SEVEN_B, mode: 'train', vram: 'rtx-4090' })
  assert.equal(together.suggestions.length, 1)
  assert.equal(together.suggestions[0].flags, '--checkpointing full --trainable-fraction 0.01')
  assert.ok(together.suggestions[0].perGpuGiB <= 24 * 0.9)
})

test('training: the largest micro-batch and sequence that fit', () => {
  const input = resolveGpuFitInput({ ...SEVEN_B, mode: 'train', trainableFraction: 0.01, gpus: 1 })
  // Per row: 8.5 GiB of activations. Fixed: 13.9 GiB of states + 2.5 GiB. (72 - 16.4) / 8.5 = 6.5.
  assert.equal(maxBatchToFit(input), 6)
  assert.ok(maxSeqToFit(input) >= 2048 * 6)
})

test('presets and flags: an explicit value beats the preset; a missing shape is an error', () => {
  assert.equal(resolveGpuFitInput({ model: 'Llama-3.1-8B', vram: 'h100' }).kvHeads, 8)
  assert.equal(resolveGpuFitInput({ model: 'llama-3.1-8b', kvHeads: 32, vram: 80 }).kvHeads, 32)
  assert.equal(resolveGpuFitInput({ model: 'llama-3.1-8b', vram: 'a100-40g' }).vramGiB, 40)
  assert.throws(() => resolveGpuFitInput({ vram: 80, paramsB: 7 }), GpuFitInputError)
  assert.throws(() => resolveGpuFitInput({ model: 'nope', vram: 80 }), /model must be one of/)
  assert.throws(() => resolveGpuFitInput({ ...SERVE_8B, vram: 'no-such-gpu' }), /vram must be/)
  assert.throws(
    () => resolveGpuFitInput({ ...SEVEN_B, mode: 'train', dtype: 'awq4' }),
    /training dtype/
  )
  assert.throws(() => resolveGpuFitInput({ ...SERVE_8B, kvHeads: 64 }), /kv-heads cannot exceed/)
})

test('the plain-text answer names the part sizes, GPUs needed and the way out', () => {
  const text = describeGpuFit(calculateGpuFit({ ...SEVEN_B, mode: 'train' }))
  assert.match(text, /Training 7B in bf16 with adamw/)
  assert.match(text, /weights 13\.0 · gradients 13\.0 · optimizer 78\.2/)
  assert.match(text, /out of memory likely/)
  assert.match(text, /By sharding: none never · zero1 3 · zero2 2 · zero3 2/)
  assert.match(text, /--trainable-fraction 0\.01/)
  assert.match(describeGpuFit(calculateGpuFit(SERVE_8B)), /Headroom 46\.6 GiB: fits/)
})
