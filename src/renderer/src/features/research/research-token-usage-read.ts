import { useCallback, useEffect, useRef, useState } from 'react'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { ipcOrRuntimeTargetForHostId } from '@/runtime/runtime-client-target'
import { parseExecutionHostId } from '../../../../shared/execution-host'
import type { ResearchProjectTokenUsageResult } from '../../../../shared/research/research-token-usage-api'
import type { ResearchHomeProject, ResearchHomeWorkspace } from './research-home-projects'

/** The first read of a large project parses its transcripts on the host; later ones are quick. */
const TOKEN_USAGE_TIMEOUT_MS = 120_000
const READS_AT_ONCE = 3
export const TOKEN_USAGE_PROJECTS_SHOWN = 8

export type TokenUsagePeriod = '7d' | 'all'

export type ProjectTokenRead =
  | { status: 'loading' }
  | { status: 'ready'; result: ResearchProjectTokenUsageResult; period: TokenUsagePeriod }
  | { status: 'error'; message: string }
  | { status: 'unsupported'; message: string }

/** The folder whose sessions count for a project: its main checkout, else its newest workspace. */
export function tokenUsageWorkspace(project: ResearchHomeProject): ResearchHomeWorkspace | null {
  return project.workspaces.find((workspace) => workspace.isMain) ?? project.workspaces[0] ?? null
}

function readProjectTokenUsage(
  workspace: ResearchHomeWorkspace,
  period: TokenUsagePeriod
): Promise<ProjectTokenRead> {
  // Why: a plain SSH folder has no Aster server to read its host's ~/.claude; the desktop cannot.
  if (parseExecutionHostId(workspace.executionHostId)?.kind === 'ssh') {
    return Promise.resolve({
      status: 'unsupported',
      message:
        'Token use is read by the Aster server on the project’s host. Connect this host as an Aster server to see it.'
    })
  }
  const target = ipcOrRuntimeTargetForHostId(workspace.executionHostId)
  if (!target) {
    return Promise.resolve({ status: 'unsupported', message: 'The project’s host is unavailable.' })
  }
  return callRuntimeRpc<ResearchProjectTokenUsageResult>(
    target,
    'researchProject.tokenUsage',
    {
      worktree: `id:${workspace.id}`,
      since: period === 'all' ? undefined : period,
      utcOffsetMinutes: -new Date().getTimezoneOffset()
    },
    { timeoutMs: TOKEN_USAGE_TIMEOUT_MS }
  ).then(
    (result): ProjectTokenRead => ({ status: 'ready', result, period }),
    (error: unknown): ProjectTokenRead => ({
      status: 'error',
      message: error instanceof Error ? error.message : String(error)
    })
  )
}

/**
 * Token use of the given projects for `period`, read once when shown and again on `refresh`;
 * never polled. A read that ran out of its parse budget continues on the next refresh.
 */
export function useResearchTokenUsage(
  projects: readonly ResearchHomeProject[],
  period: TokenUsagePeriod
): { reads: Readonly<Record<string, ProjectTokenRead>>; refreshing: boolean; refresh: () => void } {
  const [reads, setReads] = useState<Record<string, ProjectTokenRead>>({})
  const [refreshing, setRefreshing] = useState(false)
  const generation = useRef(0)
  const inputs = useRef({ projects, period })
  inputs.current = { projects, period }

  const refresh = useCallback(() => {
    const current = ++generation.current
    const { projects: shown, period: window } = inputs.current
    const queue = shown.flatMap((project) => {
      const workspace = tokenUsageWorkspace(project)
      return workspace ? [{ key: project.key, workspace }] : []
    })
    setRefreshing(true)
    setReads((previous) => {
      const next = { ...previous }
      for (const { key } of queue) {
        // Why keep a shown result of the same period: its numbers stay readable during the read.
        const shownRead = next[key]
        if (shownRead?.status !== 'ready' || shownRead.period !== window) {
          next[key] = { status: 'loading' }
        }
      }
      return next
    })
    const worker = async (): Promise<void> => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const read = await readProjectTokenUsage(item.workspace, window)
        if (generation.current !== current) {
          return
        }
        const { key } = item
        setReads((previous) => ({ ...previous, [key]: read }))
      }
    }
    void Promise.all(Array.from({ length: READS_AT_ONCE }, worker)).finally(() => {
      if (generation.current === current) {
        setRefreshing(false)
      }
    })
  }, [])

  const projectKeys = projects.map((project) => project.key).join('\n')
  useEffect(() => {
    refresh()
    return () => {
      generation.current += 1
    }
  }, [refresh, period, projectKeys])

  return { reads, refreshing, refresh }
}
