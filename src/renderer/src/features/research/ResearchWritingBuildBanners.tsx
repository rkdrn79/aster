import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { ResearchWritingCompileStatus } from './ResearchWritingCompileLog'
import {
  compileProblemCounts,
  describeBuildFailure,
  explainCompileMessage,
  type CompileLogProblem
} from './research-writing-compile-log'
import type { WritingCompile } from './research-writing-compile'

/**
 * What the PDF pane says about the build above the PDF: progress while it runs, a failure in plain
 * words with a link to the first error's TeX line, and a reminder about unsaved TeX files.
 */
export function ResearchWritingBuildBanners({
  build,
  problems,
  hasPdf,
  dirtyTeXFiles,
  onViewLog,
  onOpenSource
}: {
  build: WritingCompile
  problems: readonly CompileLogProblem[]
  hasPdf: boolean
  dirtyTeXFiles: number
  onViewLog: () => void
  onOpenSource?: (relativePath: string, line: number) => void
}): React.JSX.Element {
  const failure =
    build.error && !build.compiling ? describeBuildFailure(build.error, problems) : null
  const counts = compileProblemCounts(problems)
  const target = failure?.problem ?? null
  return (
    <>
      {build.compiling ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
          <ResearchWritingCompileStatus log={build.log} startedAt={build.startedAt} />
          <Button size="xs" variant="ghost" onClick={onViewLog}>
            {translate('research.writing.pdf.log', 'Log')}
          </Button>
          {build.canCancel ? (
            <Button size="xs" variant="outline" onClick={build.cancel}>
              {translate('research.writing.pdf.cancel', 'Cancel')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {failure ? (
        <div
          role="alert"
          className="flex items-start gap-2 border-b border-border px-3 py-2 text-xs text-destructive"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <p>
              {failure.text}
              {hasPdf
                ? ` ${translate('research.writing.pdf.showingPrevious', 'Showing the previous PDF.')}`
                : ''}
            </p>
            {target ? (
              <button
                type="button"
                disabled={!target.sourcePath || !onOpenSource}
                title={translate('research.writing.build.showInTex', 'Show in TeX source')}
                className="block w-full min-w-0 truncate rounded-sm text-left text-foreground underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:no-underline"
                onClick={() => {
                  if (target.sourcePath && onOpenSource) {
                    onOpenSource(target.sourcePath, target.line)
                  }
                }}
              >
                <span className="font-mono tabular-nums">
                  {target.file}:{target.line}
                </span>{' '}
                {explainCompileMessage(target.message) ?? target.message}
              </button>
            ) : null}
            {counts.errors + counts.warnings > 1 ? (
              <p className="tabular-nums text-muted-foreground">
                {translate(
                  'research.writing.build.counts',
                  '{{errors}} errors and {{warnings}} warnings in the build log',
                  { errors: counts.errors, warnings: counts.warnings }
                )}
              </p>
            ) : null}
          </div>
          {build.log ? (
            <Button size="xs" variant="outline" onClick={onViewLog}>
              {translate('research.writing.pdf.viewLog', 'View log')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {dirtyTeXFiles > 0 ? (
        <p role="status" className="border-b border-border px-3 py-2 text-xs text-muted-foreground">
          {translate(
            'research.writing.pdf.unsaved',
            '{{count}} unsaved TeX files. Save before compiling.',
            {
              count: dirtyTeXFiles,
              defaultValue_one: '{{count}} unsaved TeX file. Save before compiling.'
            }
          )}
        </p>
      ) : null}
    </>
  )
}
