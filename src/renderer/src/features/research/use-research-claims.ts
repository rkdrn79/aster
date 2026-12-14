import { useCallback, useEffect, useRef, useState } from 'react'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import type {
  ResearchClaimsAuditResult,
  ResearchUnbackedNumbers
} from '../../../../shared/research/research-harness-results'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import { isResearchHostOffline, researchRecordsReachable } from './research-host-records'

export type ResearchClaimsState = {
  /** False on a server that has no Aster runtime to ask (a direct SSH workspace). */
  available: boolean
  audit: ResearchClaimsAuditResult | null
  scan: ResearchUnbackedNumbers | null
  scanError: string | null
  error: string | null
  /** The project's server is not connected; nothing was read. */
  offline: boolean
  checking: boolean
  recheck: () => void
}

/** The paper's claims audit; the unbacked-number scan runs only while the panel is open. */
export function useResearchClaims(
  experiment: ExperimentRecord,
  panelOpen: boolean
): ResearchClaimsState {
  const { hostId, workspaceId, workspacePath } = experiment
  const available = researchRecordsReachable(hostId)
  const [audit, setAudit] = useState<ResearchClaimsAuditResult | null>(null)
  const [scan, setScan] = useState<ResearchUnbackedNumbers | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [offline, setOffline] = useState(false)
  const [scanError, setScanError] = useState<string | null>(null)
  const [checking, setChecking] = useState(false)
  const request = useRef(0)

  const read = useCallback(
    async (withScan: boolean): Promise<void> => {
      if (!available) {
        return
      }
      const host = { hostId, workspaceId }
      const current = ++request.current
      setChecking(true)
      const [nextAudit, nextScan] = await Promise.all([
        researchRecords.claims.audit(host, { workspacePath }).then(
          (value) => ({ value, error: null, offline: false }),
          (cause: unknown) => ({
            value: null,
            error: isResearchHostOffline(cause) ? null : researchErrorText(cause),
            offline: isResearchHostOffline(cause)
          })
        ),
        withScan
          ? researchRecords.claims.scan(host, { workspacePath }).then(
              (value) => ({ value, error: null }),
              (cause: unknown) => ({ value: null, error: researchErrorText(cause) })
            )
          : null
      ])
      if (current !== request.current) {
        return
      }
      setAudit(nextAudit.value)
      setError(nextAudit.error)
      setOffline(nextAudit.offline)
      if (nextScan) {
        setScan(nextScan.value)
        setScanError(nextScan.error)
      }
      setChecking(false)
    },
    [available, hostId, workspaceId, workspacePath]
  )

  useEffect(() => {
    void read(panelOpen)
    return () => {
      request.current += 1
    }
  }, [panelOpen, read])

  const recheck = useCallback(() => void read(true), [read])
  return { available, audit, scan, scanError, error, offline, checking, recheck }
}
