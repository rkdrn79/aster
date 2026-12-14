import { useCallback, useEffect, useRef, useState } from 'react'
import type { WritingCheckResult } from '../../../../shared/research/research-writing-results'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import {
  isResearchHostOffline,
  researchRecordsReachable,
  type ResearchRecordsOwner
} from './research-host-records'

export type ResearchWritingCheckState = {
  /** False on a server that has no Aster runtime to ask (a direct SSH workspace). */
  available: boolean
  result: WritingCheckResult | null
  error: string | null
  /** The project's server is not connected; nothing was checked. */
  offline: boolean
  checking: boolean
  recheck: () => void
}

/** The manuscript's writing check; it runs when the panel opens and on Re-check. */
export function useResearchWritingCheck(
  owner: ResearchRecordsOwner,
  panelOpen: boolean
): ResearchWritingCheckState {
  const { hostId, workspaceId, workspacePath } = owner
  const available = researchRecordsReachable(hostId)
  const [result, setResult] = useState<WritingCheckResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)
  const [checking, setChecking] = useState(false)
  const request = useRef(0)

  const read = useCallback(async (): Promise<void> => {
    if (!available) {
      return
    }
    const current = ++request.current
    setChecking(true)
    const next = await researchRecords.writing
      .check({ hostId, workspaceId }, { workspacePath })
      .then(
        (value) => ({ value, error: null, offline: false }),
        (cause: unknown) => ({
          value: null,
          error: isResearchHostOffline(cause) ? null : researchErrorText(cause),
          offline: isResearchHostOffline(cause)
        })
      )
    if (current !== request.current) {
      return
    }
    setResult(next.value)
    setError(next.error)
    setOffline(next.offline)
    setChecking(false)
  }, [available, hostId, workspaceId, workspacePath])

  useEffect(() => {
    if (panelOpen) {
      void read()
    }
    return () => {
      request.current += 1
      setChecking(false)
    }
  }, [panelOpen, read])

  const recheck = useCallback(() => void read(), [read])
  return { available, result, error, offline, checking, recheck }
}
