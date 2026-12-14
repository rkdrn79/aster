export const GPU_FIT_SCHEMA: 'aster_gpu_fit/v1'
export const GIB: number
export const WEIGHT_BYTES_PER_PARAM: Readonly<Record<string, number>>
export const KV_BYTES_PER_ELEMENT: Readonly<Record<string, number>>
export const TRAIN_DTYPES: readonly string[]
export const OPTIMIZER_STATE_BYTES: Readonly<Record<string, number>>
export const SHARD_STAGES: Readonly<Record<string, number>>
export const CHECKPOINTING_MODES: readonly string[]
export const GPU_PRESETS: Readonly<Record<string, number>>
export const MODEL_PRESETS: Readonly<
  Record<
    string,
    {
      paramsB: number
      layers: number
      hidden: number
      heads: number
      kvHeads: number
      headDim: number
      vocab: number
    }
  >
>
export const GPU_FIT_CLAIM_BOUNDARY: string

export class GpuFitInputError extends Error {}

/** What a person or a flag set can give; see resolveGpuFitInput for defaults. */
export type GpuFitRequest = {
  mode?: 'inference' | 'train'
  model?: string
  paramsB?: number
  layers?: number
  heads?: number
  kvHeads?: number
  headDim?: number
  hidden?: number
  vocab?: number
  dtype?: string
  kvDtype?: string
  batch?: number
  seq?: number
  vram?: number | string
  gpus?: number
  utilization?: number
  overheadGiB?: number
  checkpointing?: string
  optimizer?: string
  shard?: string
  trainableFraction?: number
}

export type GpuFitInput = Required<Omit<GpuFitRequest, 'model' | 'vram'>> & {
  model: string | null
  vramGiB: number
}

export type GpuFitSuggestion = {
  change: string
  flags: string
  perGpuGiB: number
  fits: true
}

export type GpuFitVerdict = 'fits' | 'tight_headroom' | 'oom_likely' | 'invalid_tp_divisibility'

export type GpuFitResult = {
  schema: typeof GPU_FIT_SCHEMA
  mode: 'inference' | 'train'
  inputs: GpuFitInput
  perGpuGiB: Record<string, number> & { total: number }
  usableGiBPerGpu: number
  headroomGiB: number
  verdict: GpuFitVerdict
  fits: boolean
  gpusNeeded: number | null
  gpusNeededByShard?: Record<string, number | null>
  maxBatchAtThisPlan: number | null
  parallelism?: {
    tp: number
    attentionHeadsDivisible: boolean
    kvHeadsDivisibleOrReplicated: boolean
  }
  suggestions: GpuFitSuggestion[]
  claim_boundary: string
}

export type GpuMemoryPicture = {
  parts: Record<string, number>
  total: number
  usable: number
  headroom: number
  valid: boolean
  verdict: GpuFitVerdict
}

export function parseVram(value: number | string): number
export function resolveGpuFitInput(raw: GpuFitRequest): GpuFitInput
export function evaluate(input: GpuFitInput, gpus?: number): GpuMemoryPicture
export function minGpusToFit(input: GpuFitInput): number | null
export function maxBatchToFit(input: GpuFitInput): number | null
export function maxSeqToFit(input: GpuFitInput): number
export function suggestChanges(input: GpuFitInput): GpuFitSuggestion[]
export function calculateGpuFit(raw: GpuFitRequest): GpuFitResult
export function describeGpuFit(result: GpuFitResult): string
