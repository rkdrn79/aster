import { useMemo, useRef, useState, useEffect } from 'react'
import type { ResearchComputeSample } from '../../../../shared/research/research-compute-probe'
import { translate } from '@/i18n/i18n'
import {
  openResearchJobLogTerminal,
  openResearchJobRun,
  researchJobTerminalWorkspace
} from './research-compute-open-log'
import type { ResearchComputeJobEntry } from './research-compute-usage'
import type { ResearchComputeWorkspace } from './research-compute-workspaces'
import { useResearchHomeProjects } from './research-home-projects'
import { ResearchSlurmLogDialog } from './ResearchSlurmLogDialog'

/**
 * "Open log" on a Compute job: its Run when it has one, else a confirmed log file followed in a
 * Terminal on its server. `dialog` is the confirmation to render once on the page.
 */
export function useResearchComputeJobLog({
  samples,
  workspacesByTarget,
  dialFor
}: {
  samples: Readonly<Record<string, ResearchComputeSample>>
  workspacesByTarget: ReadonlyMap<string, readonly ResearchComputeWorkspace[]>
  dialFor: (targetId: string) => boolean
}): {
  open: (entry: ResearchComputeJobEntry) => void
  dialog: React.JSX.Element
} {
  const projects = useResearchHomeProjects()
  const [entry, setEntry] = useState<ResearchComputeJobEntry | null>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  // Why the target and the sample's resolved paths: a link or symlink can put a project elsewhere.
  const sample = entry ? samples[entry.targetId] : undefined
  const workspaces = entry ? workspacesByTarget.get(entry.targetId) : undefined
  const folders = useMemo(
    () => [
      ...(workspaces ?? []).map((workspace) => workspace.path),
      ...Object.values(sample?.resolvedWorkspacePaths ?? {})
    ],
    [workspaces, sample?.resolvedWorkspacePaths]
  )
  return {
    // Why a Run first: a job linked to one has its log in the Run, with the rest of the Run.
    open: (job) => {
      void openResearchJobRun(job, projects).then((opened) => {
        if (!opened && mounted.current) {
          setEntry(job)
        }
      })
    },
    dialog: (
      <ResearchSlurmLogDialog
        entry={entry}
        dial={entry ? dialFor(entry.targetId) : false}
        folders={folders}
        onClose={() => setEntry(null)}
        onFollow={(job, path) => {
          if (!researchJobTerminalWorkspace(projects, job)) {
            return translate(
              'research.compute.jobLog.noProject',
              'No open project lives on {{host}}, so there is no Terminal there to follow the log in. Copy the path and open it from a project on that server.',
              { host: job.hostLabel }
            )
          }
          return openResearchJobLogTerminal(job, path, projects)
            ? null
            : translate(
                'research.compute.jobLog.noTerminal',
                'A Terminal could not be started on {{host}} from here.',
                { host: job.hostLabel }
              )
        }}
      />
    )
  }
}
