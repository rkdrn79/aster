import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Download, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchTextTail } from './research-source-reader'
import { classifyLogLines, filterLogLines } from './research-log-lines'

const SHOWN_LINES = 1000

export function ResearchLogPanel({
  path,
  log,
  error,
  failed = false,
  absentNote = null,
  onOpenFull,
  onSave
}: {
  path: string
  log: ResearchTextTail | null
  error: string | null
  /** Why there is no log to show: not on this host, none yet, or empty. */
  absentNote?: string | null
  /** A failed Run's log names its error lines in the heading. */
  failed?: boolean
  /** Opens the whole file in the editor; absent where no editor can reach it. */
  onOpenFull?: () => void
  /** Saves the whole log file to this Mac, not only the tail loaded here. */
  onSave?: () => void
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [showMetricLines, setShowMetricLines] = useState(false)
  const [copiedText, setCopiedText] = useState<string | null>(null)
  const [copyFailedFor, setCopyFailedFor] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement | null>(null)
  // Why: a log is read from its tail; stay pinned there until the reader scrolls up.
  const pinnedToTail = useRef(true)
  const lines = useMemo(() => classifyLogLines(log?.text ?? ''), [log?.text])
  const matchingLines = filterLogLines(lines, { showMetricLines, query })
  const visibleLines = matchingLines.slice(-SHOWN_LINES)
  const hiddenMetricLines = showMetricLines
    ? 0
    : lines.filter((line) => line.kind === 'metric').length
  const errorLines = lines.filter((line) => line.kind === 'error').length
  const search = query.trim()

  useLayoutEffect(() => {
    const element = scroller.current
    if (element && (pinnedToTail.current || search)) {
      element.scrollTop = element.scrollHeight
    }
  }, [log?.text, showMetricLines, search])

  async function copyLoadedTail(): Promise<void> {
    if (!log) {
      return
    }
    try {
      await window.api.ui.writeClipboardText(log.text)
      setCopiedText(log.text)
      setCopyFailedFor(null)
    } catch {
      setCopiedText(null)
      setCopyFailedFor(log.text)
    }
  }

  const status =
    error && log
      ? ` · ${translate('research.runInspector.log.couldntRefresh', "couldn't refresh")}`
      : log
        ? log.truncated
          ? ` · ${translate('research.runInspector.log.lastTail', 'last 256 KiB')}`
          : ''
        : absentNote
          ? ''
          : ` · ${translate('research.runInspector.log.unavailable', 'unavailable')}`

  return (
    <section aria-label={translate('research.runInspector.log.aria', 'Run log')}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium" title={path}>
          {translate('research.runInspector.log.heading', 'Log')}
          {status}
          {failed && errorLines ? (
            <span className="ml-2 text-xs font-normal text-destructive">
              {translate(
                'research.runInspector.log.errorLinesHighlighted',
                '{{count}} error lines highlighted',
                { count: errorLines, defaultValue_one: '{{count}} error line highlighted' }
              )}
            </span>
          ) : null}
        </h3>
        {onOpenFull ? (
          <Button size="xs" variant="ghost" onClick={onOpenFull}>
            <ExternalLink aria-hidden />
            {translate('research.runInspector.actions.openFullLog', 'Open full log')}
          </Button>
        ) : null}
      </div>
      {error ? <p className="mt-1 text-xs text-destructive">{error}</p> : null}
      {absentNote && !log ? (
        <p role="status" className="mt-1 text-xs text-muted-foreground">
          {absentNote}
        </p>
      ) : null}
      {log ? (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Input
              aria-label={translate(
                'research.runInspector.log.searchAria',
                'Search loaded log tail'
              )}
              placeholder={translate('research.runInspector.log.searchPlaceholder', 'Search log')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-8 min-w-48 flex-1"
            />
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch
                checked={showMetricLines}
                onCheckedChange={setShowMetricLines}
                aria-label={translate(
                  'research.runInspector.log.showMetricLines',
                  'Show metric lines'
                )}
              />
              {translate('research.runInspector.log.showMetricLines', 'Show metric lines')}
            </label>
            <Button
              size="xs"
              variant="outline"
              title={
                log.truncated
                  ? translate(
                      'research.runInspector.log.copyTailTitle',
                      'Copies the last 256 KiB. Save the log to get all of it.'
                    )
                  : undefined
              }
              onClick={() => void copyLoadedTail()}
            >
              {translate('research.runInspector.log.copy', 'Copy log')}
            </Button>
            {onSave ? (
              <Button
                size="xs"
                variant="outline"
                title={translate(
                  'research.runInspector.log.saveTitle',
                  'Save the whole log file to this computer'
                )}
                onClick={onSave}
              >
                <Download aria-hidden />
                {translate('research.runInspector.log.save', 'Save')}
              </Button>
            ) : null}
          </div>
          {search || visibleLines.length < matchingLines.length || hiddenMetricLines ? (
            <p className="mt-1 text-2xs text-muted-foreground">
              {search || visibleLines.length < matchingLines.length
                ? search
                  ? translate(
                      'research.runInspector.log.showingMatching',
                      'Showing {{shown}} of {{count}} matching lines',
                      {
                        shown: visibleLines.length,
                        count: matchingLines.length,
                        defaultValue_one: 'Showing {{shown}} of {{count}} matching line'
                      }
                    )
                  : translate(
                      'research.runInspector.log.showing',
                      'Showing {{shown}} of {{count}} lines',
                      {
                        shown: visibleLines.length,
                        count: matchingLines.length,
                        defaultValue_one: 'Showing {{shown}} of {{count}} line'
                      }
                    )
                : null}
              {hiddenMetricLines
                ? `${search || visibleLines.length < matchingLines.length ? ' · ' : ''}${translate(
                    'research.runInspector.log.hiddenMetricLines',
                    '{{count}} ASTER_METRIC/ASTER_MEDIA lines hidden',
                    {
                      count: hiddenMetricLines,
                      defaultValue_one: '{{count}} ASTER_METRIC/ASTER_MEDIA line hidden'
                    }
                  )}`
                : null}
            </p>
          ) : null}
          {copiedText === log.text ? (
            <p role="status" className="text-xs text-muted-foreground">
              {translate('research.runInspector.log.copied', 'Copied.')}
            </p>
          ) : null}
          {copyFailedFor === log.text ? (
            <p role="alert" className="text-xs text-destructive">
              {translate(
                'research.runInspector.log.copyFailed',
                'Could not copy the log. Try again.'
              )}
            </p>
          ) : null}
          <div
            ref={scroller}
            onScroll={(event) => {
              const element = event.currentTarget
              pinnedToTail.current =
                element.scrollHeight - element.scrollTop - element.clientHeight < 24
            }}
            className="scrollbar-sleek mt-2 max-h-[min(28rem,60vh)] overflow-auto rounded-lg bg-muted/70 py-2 font-mono text-xs dark:bg-muted/55"
          >
            <pre data-log-lines className="whitespace-pre-wrap break-words">
              {visibleLines.length ? (
                visibleLines.map((line, index) => (
                  <span
                    key={index}
                    className={cn(
                      'block px-3',
                      line.kind === 'error' && 'bg-destructive/10 text-destructive',
                      line.kind === 'metric' && 'text-muted-foreground'
                    )}
                  >
                    {line.text || ' '}
                  </span>
                ))
              ) : (
                <span className="block px-3">
                  {search
                    ? translate('research.runInspector.log.noMatching', 'No matching lines.')
                    : (absentNote ??
                      translate('research.runInspector.log.empty', 'The log is empty.'))}
                </span>
              )}
            </pre>
          </div>
        </>
      ) : null}
    </section>
  )
}
