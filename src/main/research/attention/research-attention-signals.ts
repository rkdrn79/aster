import type { ResearchAttentionSignal } from '../../../shared/research/research-inbox'

// One lane for "the person should see this now" from the host's research services (a graph wake,
// a failed watch delivery, a hook notice, a job held). The attention service subscribes, derives
// the inbox again and pushes; an emitter never formats a push itself.

type ResearchAttentionListener = (signal: ResearchAttentionSignal) => void

const listeners = new Set<ResearchAttentionListener>()

/** Raise a signal; a listener that throws never stops the others or the emitter. */
export function dispatchResearchAttention(signal: ResearchAttentionSignal): void {
  for (const listener of listeners) {
    try {
      listener(signal)
    } catch (error) {
      console.warn('[research-attention] listener failed', error)
    }
  }
}

/** Returns its unsubscribe. */
export function onResearchAttention(listener: ResearchAttentionListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
