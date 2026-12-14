import { z } from 'zod'
import {
  MAX_CHAIN_ENTRIES,
  MODEL_WORK_CATEGORIES
} from '../../research-harness/research-model-chains.mjs'
import { requiredString } from './rpc-param-primitives'

const ChainEntry = z.object({
  model: z.string().min(1).max(128),
  effort: z.string().min(1).max(128).optional()
})

/** A worker Aster started by kind of work: the chain it was routed on, so the host can walk it. */
export const ResearchModelRegisterParams = z.object({
  sessionId: requiredString('Missing sessionId'),
  category: z.enum(MODEL_WORK_CATEGORIES),
  provider: z.enum(['claude', 'codex']),
  chain: z.array(ChainEntry).min(1).max(MAX_CHAIN_ENTRIES),
  /** The chain entry the worker was started on; 0 unless a person's launch skipped resting entries. */
  index: z
    .number()
    .int()
    .min(0)
    .max(MAX_CHAIN_ENTRIES - 1)
    .optional()
})
