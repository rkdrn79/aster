// Known models and GPUs for `aster gpu fit`. Sizes are the published config values, rounded to the
// quoted precision; a preset only saves typing, and any flag overrides it.

/** name -> { paramsB, layers, hidden, heads, kvHeads, headDim, vocab } */
export const MODEL_PRESETS = Object.freeze({
  gpt2: {
    paramsB: 0.124,
    layers: 12,
    hidden: 768,
    heads: 12,
    kvHeads: 12,
    headDim: 64,
    vocab: 50257
  },
  'gpt2-xl': {
    paramsB: 1.558,
    layers: 48,
    hidden: 1600,
    heads: 25,
    kvHeads: 25,
    headDim: 64,
    vocab: 50257
  },
  'llama-2-7b': {
    paramsB: 6.738,
    layers: 32,
    hidden: 4096,
    heads: 32,
    kvHeads: 32,
    headDim: 128,
    vocab: 32000
  },
  'llama-2-13b': {
    paramsB: 13.016,
    layers: 40,
    hidden: 5120,
    heads: 40,
    kvHeads: 40,
    headDim: 128,
    vocab: 32000
  },
  'mistral-7b': {
    paramsB: 7.242,
    layers: 32,
    hidden: 4096,
    heads: 32,
    kvHeads: 8,
    headDim: 128,
    vocab: 32000
  },
  'llama-3.2-1b': {
    paramsB: 1.236,
    layers: 16,
    hidden: 2048,
    heads: 32,
    kvHeads: 8,
    headDim: 64,
    vocab: 128256
  },
  'llama-3.2-3b': {
    paramsB: 3.213,
    layers: 28,
    hidden: 3072,
    heads: 24,
    kvHeads: 8,
    headDim: 128,
    vocab: 128256
  },
  'llama-3.1-8b': {
    paramsB: 8.03,
    layers: 32,
    hidden: 4096,
    heads: 32,
    kvHeads: 8,
    headDim: 128,
    vocab: 128256
  },
  'llama-3.1-70b': {
    paramsB: 70.554,
    layers: 80,
    hidden: 8192,
    heads: 64,
    kvHeads: 8,
    headDim: 128,
    vocab: 128256
  },
  'qwen2.5-7b': {
    paramsB: 7.616,
    layers: 28,
    hidden: 3584,
    heads: 28,
    kvHeads: 4,
    headDim: 128,
    vocab: 152064
  },
  'qwen2.5-72b': {
    paramsB: 72.706,
    layers: 80,
    hidden: 8192,
    heads: 64,
    kvHeads: 8,
    headDim: 128,
    vocab: 152064
  }
})

/** name -> memory in GiB (what nvidia-smi shows as MiB / 1024). */
export const GPU_PRESETS = Object.freeze({
  t4: 16,
  'v100-16g': 16,
  'v100-32g': 32,
  a10: 24,
  l4: 24,
  'rtx-3090': 24,
  'rtx-4090': 24,
  a6000: 48,
  l40s: 48,
  'a100-40g': 40,
  'a100-80g': 80,
  h100: 80,
  h200: 141
})
