import { useEffect, useState } from 'react'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import type { ResearchRunWatchSummary } from '../../../../shared/research/research-run-agent-status'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { chatWatches, type ChatWatch } from './native-chat-worker-chips'

const WATCH_REFRESH_MS = 30_000
const NO_WATCHES: ChatWatch[] = []

/**
 * The active research watches that wake this chat, read from the host that owns it
 * (`researchRun.watchList`). Re-read every 30 s while the chat is visible and again when `refreshKey`
 * changes, since an agent sets a watch during a turn. A host without the method shows none.
 */
export function useChatResearchWatches(args: {
  target: RuntimeClientTarget
  sessionId: string
  isVisible: boolean
  refreshKey?: unknown
}): ChatWatch[] {
  const { target, sessionId, isVisible, refreshKey } = args
  const environmentId = target.kind === 'environment' ? target.environmentId : null
  const [held, setHeld] = useState<{ owner: string; watches: ChatWatch[] }>()
  const owner = `${environmentId ?? 'local'}\0${sessionId}`
  useEffect(() => {
    if (!isVisible) {
      return
    }
    let active = true
    let reading = false
    const read = (): void => {
      if (reading) {
        return
      }
      reading = true
      callRuntimeRpc<{ watches: ResearchRunWatchSummary[] }>(
        environmentId ? { kind: 'environment', environmentId } : { kind: 'local' },
        'researchRun.watchList',
        {},
        { timeoutMs: 10_000 }
      )
        .then((answer) => {
          if (!active) {
            return
          }
          const watches = chatWatches(answer.watches, sessionId)
          setHeld((current) =>
            current?.owner === owner && JSON.stringify(current.watches) === JSON.stringify(watches)
              ? current
              : { owner, watches }
          )
        })
        .catch(() => undefined)
        .finally(() => {
          reading = false
        })
    }
    const stop = installWindowVisibilityInterval({ run: read, intervalMs: WATCH_REFRESH_MS })
    return () => {
      active = false
      stop()
    }
    // refreshKey re-runs the read when a turn ends.
  }, [environmentId, isVisible, owner, refreshKey, sessionId])
  return held?.owner === owner ? held.watches : NO_WATCHES
}
