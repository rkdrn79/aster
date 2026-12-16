import { useState } from 'react'
import { toast } from 'sonner'
import { Ban, Copy, FileText, FolderInput, MoreHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchComputeJobEntry } from './research-compute-usage'
import { isPendingSlurmState, isRunningSlurmState } from './research-compute-usage'
import { formatSlurmTimestamp } from './research-compute-format'
import { isAsterHeldJob } from '../../../../shared/research/research-gpu-budget'
import { slurmPendingReasonHint } from './research-slurm-summary'
import { researchJobWatchKey, type ResearchJobWatchLabel } from './use-research-job-watches'

function asterHeldHint(): { text: string; blocking: boolean } {
  return {
    text: translate('research.slurmTable.held', 'Held until your GPU limits have room'),
    blocking: false
  }
}

async function copyJobText(text: string, copied: string): Promise<void> {
  try {
    await window.api.ui.writeClipboardText(text)
    toast.success(copied, { description: text })
  } catch {
    toast.error(translate('research.slurmTable.copyFailed', "Couldn't copy"))
  }
}

/** Copy job ID, the work folder and the row's own actions, from its ⋯ and from right-click. */
function SlurmJobMenuItems({
  entry,
  actions
}: {
  entry: ResearchComputeJobEntry
  actions: ResearchSlurmJobActions
}): React.JSX.Element {
  const { job, attribution } = entry
  return (
    <>
      {actions.onOpenLog ? (
        <>
          <DropdownMenuItem onSelect={() => actions.onOpenLog?.(entry)}>
            <FileText aria-hidden /> {translate('research.slurmTable.openLog', 'Open log')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      ) : null}
      <DropdownMenuItem
        onSelect={() =>
          void copyJobText(job.jobId, translate('research.slurmTable.jobIdCopied', 'Job ID copied'))
        }
      >
        <Copy aria-hidden /> {translate('research.slurmTable.copyJobId', 'Copy job ID')}
      </DropdownMenuItem>
      {job.workDir ? (
        <DropdownMenuItem
          onSelect={() =>
            void copyJobText(
              job.workDir ?? '',
              translate('research.slurmTable.pathCopied', 'Path copied')
            )
          }
        >
          <Copy aria-hidden /> {translate('research.slurmTable.copyWorkDir', 'Copy work folder')}
        </DropdownMenuItem>
      ) : null}
      {job.command ? (
        <DropdownMenuItem
          onSelect={() =>
            void copyJobText(
              job.command ?? '',
              translate('research.slurmTable.commandCopied', 'Command copied')
            )
          }
        >
          <Copy aria-hidden /> {translate('research.slurmTable.copyCommand', 'Copy command')}
        </DropdownMenuItem>
      ) : null}
      {actions.onLinkFolder && !attribution && job.workDir ? (
        <DropdownMenuItem onSelect={() => actions.onLinkFolder?.(entry)}>
          <FolderInput aria-hidden /> {translate('research.slurmTable.linkFolder', 'Link folder')}
        </DropdownMenuItem>
      ) : null}
      {actions.onCancel && job.state !== 'CG' ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => actions.onCancel?.(entry)}>
            <Ban aria-hidden /> {translate('research.slurmTable.cancelJob', 'Cancel job…')}
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  )
}

/** A job row's ⋯ menu, which right-click on the row also opens. */
function SlurmJobRowMenu({
  entry,
  actions,
  open,
  onOpenChange
}: {
  entry: ResearchComputeJobEntry
  actions: ResearchSlurmJobActions
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={translate('research.slurmTable.actionsFor', 'Actions for job {{id}}', {
            id: entry.job.jobId
          })}
          title={translate('research.slurmTable.actions', 'Job actions')}
        >
          <MoreHorizontal aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <SlurmJobMenuItems entry={entry} actions={actions} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function SlurmStateBadge({
  state,
  blocking
}: {
  state: string
  blocking: boolean
}): React.JSX.Element {
  return (
    <span className="inline-flex items-center gap-2 font-mono">
      <span
        aria-hidden
        className={cn(
          'size-2 rounded-full bg-muted-foreground/40',
          isRunningSlurmState(state) && 'bg-status-success',
          isPendingSlurmState(state) && blocking && 'bg-status-warning'
        )}
      />
      {state}
    </span>
  )
}

/** An absent action is hidden, e.g. when this window's preload predates it. */
export type ResearchSlurmJobActions = {
  /** Opens the job's Run with its log, else follows the log file in a Terminal. */
  onOpenLog?: (entry: ResearchComputeJobEntry) => void
  onCancel?: (entry: ResearchComputeJobEntry) => void
  /** Offered on rows no project accounts for. */
  onLinkFolder?: (entry: ResearchComputeJobEntry) => void
}

export function ResearchSlurmJobTable({
  entries,
  actions,
  watchLabels
}: {
  entries: readonly ResearchComputeJobEntry[]
  actions: ResearchSlurmJobActions
  /** Agents' `research watch --job` on a row, by `researchJobWatchKey`. */
  watchLabels?: ReadonlyMap<string, ResearchJobWatchLabel>
}): React.JSX.Element {
  const [menuFor, setMenuFor] = useState<string | null>(null)
  return (
    <div className="scrollbar-sleek overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-2xs text-muted-foreground">
          <tr className="border-b border-border">
            <th className="px-4 py-2 font-medium">
              {translate('research.slurmTable.host', 'Host')}
            </th>
            <th className="px-2 py-2 font-medium">{translate('research.slurmTable.job', 'Job')}</th>
            <th className="px-2 py-2 font-medium">
              {translate('research.slurmTable.state', 'State')}
            </th>
            <th className="px-2 py-2 text-right font-medium">
              {translate('research.slurmTable.gpus', 'GPUs')}
            </th>
            <th className="px-2 py-2 font-medium">
              {translate('research.slurmTable.partition', 'Partition')}
            </th>
            <th className="px-2 py-2 font-medium">
              {translate('research.slurmTable.nodesReason', 'Nodes / reason')}
            </th>
            <th className="px-2 py-2 text-right font-medium">
              {translate('research.slurmTable.time', 'Time')}
            </th>
            <th className="px-2 py-2 font-medium">
              {translate('research.slurmTable.start', 'Start')}
            </th>
            <th className="px-2 py-2 font-medium">
              {translate('research.slurmTable.workspace', 'Workspace')}
            </th>
            <th className="px-4 py-2">
              <span className="sr-only">
                {translate('research.slurmTable.actionsHeader', 'Actions')}
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const { targetId, hostLabel, job, attribution } = entry
            const watched = watchLabels?.get(researchJobWatchKey(targetId, job.jobId))
            const pending = isPendingSlurmState(job.state)
            const hint = !pending
              ? null
              : isAsterHeldJob(job)
                ? asterHeldHint()
                : slurmPendingReasonHint(job.reason)
            return (
              <tr
                key={`${targetId}:${job.jobId}`}
                onContextMenu={(event) => {
                  event.preventDefault()
                  setMenuFor(`${targetId}:${job.jobId}`)
                }}
                onDoubleClick={(event) => {
                  // Why: a double-click on the job ID or a button keeps its own meaning.
                  if (
                    actions.onOpenLog &&
                    event.target instanceof Element &&
                    !event.target.closest('button, [data-slurm-job-id]')
                  ) {
                    actions.onOpenLog(entry)
                  }
                }}
                className="border-b border-border align-top transition-colors duration-(--duration-fast) last:border-b-0 hover:bg-accent/50"
              >
                <td className="max-w-32 truncate px-4 py-2">{hostLabel}</td>
                <td className="max-w-56 px-2 py-2">
                  <span data-slurm-job-id className="block font-mono select-text">
                    {job.jobId}
                  </span>
                  <span className="block truncate text-muted-foreground" title={job.name}>
                    {job.name}
                  </span>
                </td>
                <td className="px-2 py-2">
                  <SlurmStateBadge state={job.state} blocking={hint?.blocking ?? false} />
                  {watched ? (
                    <span
                      className="block whitespace-nowrap text-muted-foreground"
                      title={watched.title}
                    >
                      {watched.text}
                    </span>
                  ) : null}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{job.gpuCount}</td>
                <td className="max-w-28 truncate px-2 py-2" title={job.partition}>
                  {job.partition}
                </td>
                <td className="max-w-64 px-2 py-2">
                  {pending ? (
                    <>
                      <span className="block font-mono">{job.reason ?? '—'}</span>
                      {hint ? (
                        <span
                          className={cn(
                            'block text-muted-foreground',
                            hint.blocking && 'text-status-warning'
                          )}
                        >
                          {hint.text}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="block truncate font-mono" title={job.nodes ?? undefined}>
                      {job.nodes ?? '—'}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums">
                  {job.timeUsed ?? '—'}
                  <span className="text-muted-foreground"> / {job.timeLimit ?? '—'}</span>
                </td>
                <td className="whitespace-nowrap px-2 py-2 tabular-nums">
                  {pending && job.startTime ? (
                    <span title={translate('research.slurmTable.estimate', 'Scheduler estimate')}>
                      {translate('research.slurmTable.estimated', 'est. {{time}}', {
                        time: formatSlurmTimestamp(job.startTime)
                      })}
                    </span>
                  ) : (
                    formatSlurmTimestamp(pending ? null : job.startTime)
                  )}
                </td>
                <td className="max-w-56 px-2 py-2">
                  {attribution ? (
                    <span
                      className="block truncate"
                      title={`${attribution.workspace.path}${
                        attribution.matchedBy === 'command'
                          ? ` · ${translate('research.slurmTable.matchedByScript', 'matched by the batch script path')}`
                          : ''
                      }`}
                    >
                      {attribution.workspace.workspaceName}
                    </span>
                  ) : (
                    <span
                      className="block truncate font-mono text-muted-foreground"
                      title={job.workDir ?? undefined}
                    >
                      {job.workDir ?? '—'}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  {actions.onLinkFolder && !attribution && job.workDir ? (
                    <Button variant="ghost" size="xs" onClick={() => actions.onLinkFolder?.(entry)}>
                      {translate('research.slurmTable.linkFolder', 'Link folder')}
                    </Button>
                  ) : null}
                  {actions.onCancel && job.state !== 'CG' ? (
                    <Button
                      variant="ghost"
                      size="xs"
                      aria-label={translate(
                        'research.slurmTable.cancelJobId',
                        'Cancel job {{id}}',
                        {
                          id: job.jobId
                        }
                      )}
                      onClick={() => actions.onCancel?.(entry)}
                    >
                      {translate('research.slurmTable.cancel', 'Cancel')}
                    </Button>
                  ) : null}
                  <SlurmJobRowMenu
                    entry={entry}
                    actions={actions}
                    open={menuFor === `${targetId}:${job.jobId}`}
                    onOpenChange={(open) => setMenuFor(open ? `${targetId}:${job.jobId}` : null)}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
