import { useEffect, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { researchHostWorkersOf } from '@/features/research/research-host-workers'
import {
  RESEARCH_WORKERS_METHODS,
  type ResearchWorkerEntry
} from '../../../shared/research/research-inbox'

// The chats this phone's host started as workers on its own (an art director), from its worker
// ledger across every project, so the phone lists them no more than the desktop does.

const POLL_MS = 30_000
// Why a second read: a new worker's tab shows up before the host's ledger names its chat.
const SETTLE_MS = 4_000
const NONE: ReadonlySet<string> = new Set()

export function usePhoneHostWorkerSessions(tabsKey: unknown): ReadonlySet<string> {
  const [sessions, setSessions] = useState<ReadonlySet<string>>(NONE)
  useEffect(() => {
    let active = true
    const run = (): void => {
      callRuntimeRpc<{ workers: ResearchWorkerEntry[] }>(
        { kind: 'local' },
        RESEARCH_WORKERS_METHODS.list,
        {},
        { timeoutMs: 10_000 }
      )
        .then((answer) => {
          const next = researchHostWorkersOf(answer.workers).map((worker) => worker.sessionId)
          if (!active) {
            return
          }
          setSessions((current) =>
            next.length === current.size && next.every((id) => current.has(id))
              ? current
              : new Set(next)
          )
        })
        // A host before 1.4.0 has no ledger, and so no workers to leave out.
        .catch(() => undefined)
    }
    run()
    const settle = setTimeout(run, SETTLE_MS)
    const stop = installWindowVisibilityInterval({ run, intervalMs: POLL_MS })
    return () => {
      active = false
      clearTimeout(settle)
      stop()
    }
  }, [tabsKey])
  return sessions
}
