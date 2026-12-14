import { useCallback, useEffect, useRef, useState } from 'react'
import { installWindowVisibilityInterval } from '@/lib/window-visibility-interval'
import type {
  ResearchPlanApproveInput,
  ResearchPlanApproveResult,
  ResearchPlanOverview,
  ResearchPlanStageResult,
  ResearchPlanSummary
} from '../../../../shared/research/research-plans'
import { researchErrorText } from './research-error-text'
import { researchRecords } from './research-host-record-routes'
import { researchRecordsPollMs, type ResearchRecordsOwner } from './research-host-records'

const POLL_MS = 10_000

export type ResearchPlanState = {
  /** False when no workspace (here or on a server running Aster) is chosen. */
  available: boolean
  loading: boolean
  plans: ResearchPlanSummary[]
  selected: string | null
  select: (plan: string) => void
  overview: ResearchPlanOverview | null
  error: string | null
  refresh: () => Promise<void>
  stateBudget: (gpuHours: number) => Promise<void>
  approve: (input: ResearchPlanApproveInput) => Promise<ResearchPlanApproveResult>
  proposeStage: (stage: string) => Promise<ResearchPlanStageResult>
}

/**
 * The project's plans and the chosen plan's overview, on the host that owns the workspace, re-read
 * every 10 s (30 s on a server) while visible.
 */
export function useResearchPlan(owner: ResearchRecordsOwner | null): ResearchPlanState {
  const hostId = owner?.hostId ?? null
  const workspaceId = owner?.workspaceId ?? null
  const workspacePath = owner?.workspacePath ?? null
  const [plans, setPlans] = useState<ResearchPlanSummary[]>([])
  const [chosen, setChosen] = useState<string | null>(null)
  const [overview, setOverview] = useState<ResearchPlanOverview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const chosenRef = useRef(chosen)
  chosenRef.current = chosen
  const available = Boolean(owner)
  const selected = plans.some((plan) => plan.id === chosen) ? chosen : (plans[0]?.id ?? null)

  const read = useCallback(async (): Promise<void> => {
    if (!hostId || !workspaceId || !workspacePath) {
      setLoading(false)
      return
    }
    const host = { hostId, workspaceId }
    try {
      const listed = await researchRecords.plans.list(host, { workspacePath })
      setPlans(listed.plans)
      const target = listed.plans.some((plan) => plan.id === chosenRef.current)
        ? chosenRef.current
        : (listed.plans[0]?.id ?? null)
      setOverview(
        target ? await researchRecords.plans.overview(host, { workspacePath, plan: target }) : null
      )
      setError(null)
    } catch (cause) {
      setError(researchErrorText(cause))
    } finally {
      setLoading(false)
    }
  }, [hostId, workspaceId, workspacePath])

  useEffect(() => {
    let reading = false
    const run = (): void => {
      if (reading) {
        return
      }
      reading = true
      void read().finally(() => {
        reading = false
      })
    }
    run()
    return installWindowVisibilityInterval({
      run,
      intervalMs: researchRecordsPollMs(hostId ?? 'local', POLL_MS)
    })
  }, [hostId, read])

  const select = useCallback(
    (plan: string) => {
      chosenRef.current = plan
      setChosen(plan)
      void read()
    },
    [read]
  )

  const stateBudget = useCallback(
    async (gpuHours: number): Promise<void> => {
      if (!owner || !selected) {
        return
      }
      await researchRecords.plans.budget(owner, {
        workspacePath: owner.workspacePath,
        plan: selected,
        gpuHours
      })
      await read()
    },
    [owner, read, selected]
  )

  const approve = useCallback(
    async (input: ResearchPlanApproveInput): Promise<ResearchPlanApproveResult> => {
      if (!owner || !selected) {
        throw new Error('This build cannot approve plans.')
      }
      const result = await researchRecords.plans.approve(owner, {
        workspacePath: owner.workspacePath,
        plan: selected,
        ...input
      })
      await read()
      return result
    },
    [owner, read, selected]
  )

  const proposeStage = useCallback(
    async (stage: string): Promise<ResearchPlanStageResult> => {
      if (!owner || !selected) {
        throw new Error('This build cannot propose plan stages.')
      }
      const result = await researchRecords.plans.proposeStage(owner, {
        workspacePath: owner.workspacePath,
        plan: selected,
        stage
      })
      await read()
      return result
    },
    [owner, read, selected]
  )

  return {
    available,
    loading,
    plans,
    selected,
    select,
    overview: overview && overview.plan.id === selected ? overview : null,
    error,
    refresh: read,
    stateBudget,
    approve,
    proposeStage
  }
}
