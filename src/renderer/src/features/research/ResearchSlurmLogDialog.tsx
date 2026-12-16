import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { translate } from '@/i18n/i18n'
import {
  buildSlurmLogTailCommand,
  checkSlurmLogPath,
  type SlurmLogPathVerdict
} from '../../../../shared/research/research-slurm-job-log'
import type { ResearchComputeJobEntry } from './research-compute-usage'

type Reported =
  | { phase: 'reading' }
  | { phase: 'failed'; message: string }
  | { phase: 'reported'; path: string; home: string | null }

type LogView =
  | Exclude<Reported, { phase: 'reported' }>
  | { phase: 'ready'; path: string }
  | {
      phase: 'refused'
      path: string
      reason: Extract<SlurmLogPathVerdict, { ok: false }>['reason']
    }

function refusedText(reason: Extract<LogView, { phase: 'refused' }>['reason']): string {
  switch (reason) {
    case 'outside':
      return translate(
        'research.compute.jobLog.outside',
        'This file is outside your home and project folders on that server, so Aster will not open it.'
      )
    case 'pattern':
      return translate(
        'research.compute.jobLog.pattern',
        'The scheduler left a filename pattern in this path, so the file it names is not known.'
      )
    case 'relative':
      return translate(
        'research.compute.jobLog.relative',
        'The scheduler gave a path that is not absolute, so Aster cannot tell which file it is.'
      )
    case 'control':
    case 'empty':
      return translate('research.compute.jobLog.unreadable', 'This path cannot be followed safely.')
  }
}

async function copyPath(path: string): Promise<void> {
  try {
    await window.api.ui.writeClipboardText(path)
    toast.success(translate('research.slurmTable.pathCopied', 'Path copied'), { description: path })
  } catch {
    toast.error(translate('research.slurmTable.copyFailed', "Couldn't copy"))
  }
}

function LogDialogBody({
  entry,
  dial,
  folders,
  onFollow,
  onClose
}: {
  entry: ResearchComputeJobEntry
  dial: boolean
  /** Project folders on the job's server; the host's own `$HOME` counts besides them. */
  folders: readonly string[]
  /** Returns an explanation when no Terminal could follow the log. */
  onFollow: (path: string) => string | null
  onClose: () => void
}): React.JSX.Element {
  const [reported, setReported] = useState<Reported>({ phase: 'reading' })
  const [problem, setProblem] = useState<string | null>(null)
  const { job, hostLabel, targetId } = entry
  // Why derived: the folders follow each refresh of the page, and the file is asked for only once.
  const state = useMemo((): LogView => {
    if (reported.phase !== 'reported') {
      return reported
    }
    const verdict = checkSlurmLogPath(reported.path, { home: reported.home, folders })
    return verdict.ok
      ? { phase: 'ready', path: verdict.path }
      : { phase: 'refused', path: reported.path, reason: verdict.reason }
  }, [reported, folders])
  const knownPath = state.phase === 'ready' || state.phase === 'refused' ? state.path : null

  const read = useCallback(async (): Promise<void> => {
    setReported({ phase: 'reading' })
    try {
      const result = await window.api.researchCompute.jobLog({ targetId, jobId: job.jobId, dial })
      setReported(
        result.ok
          ? { phase: 'reported', path: result.path, home: result.home }
          : { phase: 'failed', message: result.message }
      )
    } catch (cause) {
      setReported({ phase: 'failed', message: String(cause) })
    }
  }, [dial, job.jobId, targetId])

  useEffect(() => {
    void read()
  }, [read])

  return (
    <DialogContent size="compact">
      <DialogHeader>
        <DialogTitle>
          {translate('research.compute.jobLog.title', 'Follow the log of job {{id}}?', {
            id: job.jobId
          })}
        </DialogTitle>
        <DialogDescription>
          {state.phase === 'ready'
            ? translate(
                'research.compute.jobLog.ready',
                'Aster will open a Terminal on {{host}} and run the command below. It only reads the file.',
                { host: hostLabel }
              )
            : translate('research.compute.jobLog.reading', '{{name}} on {{host}}', {
                name: job.name,
                host: hostLabel
              })}
        </DialogDescription>
      </DialogHeader>
      {state.phase === 'reading' ? (
        <p className="text-xs text-muted-foreground">
          {translate('research.compute.jobLog.asking', 'Asking {{host}} where the job writes…', {
            host: hostLabel
          })}
        </p>
      ) : null}
      {state.phase === 'failed' ? (
        <p role="alert" className="text-xs text-destructive">
          {state.message}
        </p>
      ) : null}
      {state.phase === 'ready' || state.phase === 'refused' ? (
        <code className="block rounded-md bg-muted px-3 py-2 font-mono text-xs break-all select-text">
          {state.phase === 'ready' ? buildSlurmLogTailCommand(state.path) : state.path}
        </code>
      ) : null}
      {state.phase === 'refused' ? (
        <p role="alert" className="text-xs text-destructive">
          {refusedText(state.reason)}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      ) : null}
      <DialogFooter>
        {state.phase === 'failed' ? (
          <Button variant="ghost" onClick={() => void read()}>
            {translate('research.compute.jobLog.retry', 'Try again')}
          </Button>
        ) : null}
        {knownPath && (state.phase === 'refused' || problem) ? (
          <Button variant="ghost" onClick={() => void copyPath(knownPath)}>
            {translate('research.slurmTable.copyPath', 'Copy path')}
          </Button>
        ) : null}
        <Button variant="ghost" onClick={onClose}>
          {translate('research.compute.jobLog.close', 'Close')}
        </Button>
        {state.phase === 'ready' ? (
          <Button
            onClick={() => {
              const failure = onFollow(state.path)
              if (failure) {
                setProblem(failure)
              } else {
                onClose()
              }
            }}
          >
            {translate('research.compute.jobLog.follow', 'Follow log')}
          </Button>
        ) : null}
      </DialogFooter>
    </DialogContent>
  )
}

/**
 * Confirms the log file a job writes before a Terminal follows it. The path comes from the job's
 * own host and must sit in the user's home or a project folder there.
 */
export function ResearchSlurmLogDialog({
  entry,
  onClose,
  ...props
}: {
  entry: ResearchComputeJobEntry | null
  dial: boolean
  folders: readonly string[]
  onFollow: (entry: ResearchComputeJobEntry, path: string) => string | null
  onClose: () => void
}): React.JSX.Element {
  return (
    <Dialog open={entry !== null} onOpenChange={(open) => !open && onClose()}>
      {entry ? (
        <LogDialogBody
          key={`${entry.targetId}:${entry.job.jobId}`}
          entry={entry}
          onClose={onClose}
          dial={props.dial}
          folders={props.folders}
          onFollow={(path) => props.onFollow(entry, path)}
        />
      ) : null}
    </Dialog>
  )
}
