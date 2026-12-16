import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, Loader2, MessageSquareText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import {
  compileLogProblems,
  compileStatusText,
  explainCompileMessage,
  type CompileLogProblem
} from './research-writing-compile-log'
import { copyTextWithToast, saveTextWithToast } from './research-save-to-computer'

/** `Downloading TeX packages (one-time)… 34s` while a build runs. */
export function ResearchWritingCompileStatus({
  log,
  startedAt
}: {
  log: string
  startedAt: number | null
}): React.JSX.Element {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const seconds = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0
  return (
    <span
      role="status"
      className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted-foreground"
    >
      <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
      <span className="text-shimmer truncate">{compileStatusText(log)}</span>
      <span className="shrink-0 tabular-nums">{seconds}s</span>
    </span>
  )
}

/** The build's full output, with the engine's `file:line` problems as links to the TeX source. */
export function ResearchWritingCompileLogDialog({
  open,
  onOpenChange,
  log,
  compiling,
  error,
  mainSourcePath,
  onOpenSource,
  onAskAgent
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  log: string
  compiling: boolean
  error: string | null
  mainSourcePath: string
  onOpenSource?: (sourcePath: string, line: number) => void
  /** Sends the build's problems to the Writing agent; resolves to an error or null. */
  onAskAgent?: (problems: readonly CompileLogProblem[]) => Promise<string | null>
}): React.JSX.Element {
  const problems = useMemo(() => compileLogProblems(log, mainSourcePath), [log, mainSourcePath])
  const logRef = useRef<HTMLPreElement | null>(null)
  // Why a callback ref: the dialog mounts its content after this component renders, so the log
  // box only exists once it is attached; it starts on the last lines, where the error is.
  const attachLog = useCallback((element: HTMLPreElement | null) => {
    logRef.current = element
    if (element) {
      element.scrollTop = element.scrollHeight
    }
  }, [])
  const [asking, setAsking] = useState(false)
  const [askError, setAskError] = useState<string | null>(null)
  const logName = `${(mainSourcePath.split('/').at(-1) ?? 'main').replace(/\.tex$/i, '')}-build.log`
  useEffect(() => {
    // Why: a running build appends at the bottom, so follow it like a terminal; a finished one
    // opens on its last lines, where the error and its context are, not on the package notes.
    if (open && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight
    }
  }, [open, log])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{translate('research.writing.build.logTitle', 'Build log')}</DialogTitle>
          <DialogDescription>
            {compiling
              ? compileStatusText(log)
              : problems.length && error
                ? translate(
                    'research.writing.build.failedLead',
                    'The last build failed. Click a problem to open its line.'
                  )
                : (error ??
                  translate(
                    'research.writing.build.logLead',
                    'Output of the last Tectonic build.'
                  ))}
          </DialogDescription>
        </DialogHeader>
        {problems.length ? (
          <ul
            className="scrollbar-sleek max-h-40 space-y-0.5 overflow-auto"
            aria-label={translate('research.writing.build.problems', 'Problems')}
          >
            {problems.map((problem) => {
              const explanation = explainCompileMessage(problem.message)
              return (
                <li key={`${problem.severity}:${problem.file}:${problem.line}:${problem.message}`}>
                  <button
                    type="button"
                    disabled={!problem.sourcePath || !onOpenSource}
                    title={
                      problem.sourcePath
                        ? translate('research.writing.build.showInTex', 'Show in TeX source')
                        : problem.message
                    }
                    className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 rounded-md px-2 py-1 text-left text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:hover:bg-transparent"
                    onClick={() => {
                      if (problem.sourcePath && onOpenSource) {
                        onOpenSource(problem.sourcePath, problem.line)
                        onOpenChange(false)
                      }
                    }}
                  >
                    <span
                      className={cn(
                        'font-mono tabular-nums',
                        problem.severity === 'error' ? 'text-destructive' : 'text-muted-foreground'
                      )}
                    >
                      {problem.file}:{problem.line}
                    </span>
                    <span className="truncate">{explanation ?? problem.message}</span>
                    {explanation ? (
                      <span className="col-start-2 truncate font-mono text-3xs text-muted-foreground">
                        {problem.message}
                      </span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
        ) : null}
        <pre
          ref={attachLog}
          className="scrollbar-sleek max-h-[50vh] min-h-24 overflow-auto whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-3 font-mono text-2xs"
        >
          {log ||
            (compiling
              ? translate('research.writing.build.waiting', 'Waiting for Tectonic…')
              : translate('research.writing.build.noOutput', 'No output.'))}
        </pre>
        {askError ? (
          <p role="alert" className="text-xs text-destructive">
            {askError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onAskAgent && problems.length && !compiling ? (
            <Button
              size="xs"
              variant="outline"
              disabled={asking}
              className="mr-auto"
              onClick={() => {
                setAsking(true)
                setAskError(null)
                void onAskAgent(problems).then((failure) => {
                  setAsking(false)
                  setAskError(failure)
                  if (!failure) {
                    onOpenChange(false)
                  }
                })
              }}
            >
              <MessageSquareText aria-hidden />
              {asking
                ? translate('research.writing.build.sending', 'Sending…')
                : translate('research.writing.build.askAgent', 'Ask Writing agent to fix')}
            </Button>
          ) : null}
          <Button
            size="xs"
            variant="ghost"
            disabled={!log}
            onClick={() =>
              void copyTextWithToast(
                log,
                translate('research.writing.build.theLog', 'the build log')
              )
            }
          >
            <Copy aria-hidden />
            {translate('research.writing.build.copyLog', 'Copy log')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            disabled={!log}
            onClick={() => void saveTextWithToast(log, logName)}
          >
            <Download aria-hidden />
            {translate('research.writing.build.saveLog', 'Save log')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
