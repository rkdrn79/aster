import { useState } from 'react'
import { CopyCheckIcon } from '@/components/ui/animated-check'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { ResearchProgressBar } from './research-progress-bar'
import { RAISED_CARD } from './research-surface-classes'

export function CharMeter({ chars, limit }: { chars: number; limit: number }): React.JSX.Element {
  const ratio = limit > 0 ? chars / limit : 0
  return (
    <div className="flex min-w-36 items-center gap-2">
      <ResearchProgressBar
        role="meter"
        aria-label={translate('research.rebuttal.assemble.charsUsed', 'Characters used')}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={chars}
        className="h-1.5 flex-1"
        fills={[
          {
            fraction: ratio,
            tone: ratio > 1 ? 'danger' : ratio > 0.9 ? 'warning' : 'muted'
          }
        ]}
      />
      <span
        className={cn(
          'shrink-0 text-xs tabular-nums',
          ratio > 1 ? 'font-medium text-destructive' : 'text-muted-foreground'
        )}
      >
        {chars.toLocaleString()} / {limit.toLocaleString()}
      </span>
    </div>
  )
}

export function OutputCard({
  title,
  text,
  chars,
  limit,
  missing,
  children,
  translation
}: {
  title: string
  text: string
  chars: number
  limit: number
  missing: string[]
  children?: React.ReactNode
  /** The same text in the reading language, with its label, shown under it. */
  translation?: { label: string; text: string } | null
}): React.JSX.Element {
  const [copied, setCopied] = useState(false)
  return (
    <article aria-label={title} className={cn(RAISED_CARD, 'overflow-hidden')}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-3 pb-2">
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h3>
        <CharMeter chars={chars} limit={limit} />
        <Button
          size="xs"
          variant="ghost"
          onClick={() =>
            void window.api.ui.writeClipboardText(text).then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            })
          }
        >
          <CopyCheckIcon copied={copied} />{' '}
          {copied
            ? translate('research.rebuttal.assemble.copied', 'Copied')
            : translate('research.rebuttal.assemble.copy', 'Copy')}
        </Button>
      </header>
      {chars > limit ? (
        <p className="mx-4 mt-1 rounded-lg bg-destructive/8 px-3 py-2 text-xs text-destructive">
          {translate(
            'research.rebuttal.assemble.overLimit',
            '{{chars}} characters over the limit. Shorten the answers below or ask the agent to check against limits.',
            { chars: (chars - limit).toLocaleString() }
          )}
        </p>
      ) : null}
      {missing.length ? (
        <p className="mx-4 mt-1 rounded-lg bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
          {translate('research.rebuttal.assemble.missing', 'No answer yet for {{items}}.', {
            items: missing.join(', ')
          })}
        </p>
      ) : null}
      {children}
      <pre className="scrollbar-sleek max-h-96 overflow-auto px-4 pt-2 pb-4 font-sans text-sm leading-6 whitespace-pre-wrap break-words">
        {text || translate('research.rebuttal.assemble.empty', 'Nothing to send yet.')}
      </pre>
      {translation ? (
        <section
          aria-label={translate(
            'research.rebuttal.assemble.translationAria',
            '{{label}} translation',
            {
              label: translation.label
            }
          )}
          className="mx-4 mb-4 border-l-2 border-border pl-3"
        >
          <p className="text-3xs font-medium text-muted-foreground">
            {translate(
              'research.rebuttal.assemble.translationNote',
              '{{label}} · for reading only, not sent',
              { label: translation.label }
            )}
          </p>
          <p className="scrollbar-sleek max-h-96 overflow-auto text-sm leading-6 break-words whitespace-pre-wrap text-muted-foreground">
            {translation.text}
          </p>
        </section>
      ) : null}
    </article>
  )
}
