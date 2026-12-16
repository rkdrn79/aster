import { useState } from 'react'
import { toast } from 'sonner'
import { CopyCheckIcon } from '@/components/ui/animated-check'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { describeClipboardWriteFailure } from '@/lib/clipboard-write-failure'
import { cn } from '@/lib/utils'
import type { RebuttalCharLimit } from '../../../../research-harness/research-rebuttal-venues.mjs'
import { ResearchProgressBar } from './research-progress-bar'
import { RAISED_CARD } from './research-surface-classes'

/**
 * Plain words for where a reply stands against its limit: how far over, how much is left, or, on
 * a per-comment venue, how many comments it takes. Nothing on a venue with no character limit.
 */
export function charLimitNote(
  chars: number,
  { limit, perComment }: RebuttalCharLimit
): string | null {
  if (limit === null || limit <= 0) {
    return null
  }
  if (perComment) {
    return chars > limit
      ? translate(
          'research.rebuttal.meter.comments',
          'Post it as {{comments}} comments of up to {{limit}} characters',
          { comments: Math.ceil(chars / limit), limit: limit.toLocaleString() }
        )
      : null
  }
  if (chars > limit) {
    return translate('research.rebuttal.meter.over', '{{chars}} characters over the limit', {
      chars: (chars - limit).toLocaleString()
    })
  }
  return chars / limit > 0.9
    ? translate('research.rebuttal.meter.left', '{{chars}} characters left', {
        chars: (limit - chars).toLocaleString()
      })
    : null
}

export function CharMeter({
  chars,
  limit,
  perComment
}: { chars: number } & RebuttalCharLimit): React.JSX.Element {
  if (limit === null) {
    return (
      <span
        className="shrink-0 text-xs tabular-nums text-muted-foreground"
        title={translate(
          'research.rebuttal.meter.noLimit',
          'No character limit: this venue takes a one-page PDF'
        )}
      >
        {translate('research.rebuttal.meter.chars', '{{chars}} characters', {
          chars: chars.toLocaleString()
        })}
      </span>
    )
  }
  const ratio = limit > 0 ? chars / limit : 0
  const note = charLimitNote(chars, { limit, perComment })
  const over = ratio > 1 && !perComment
  return (
    <div className="flex min-w-36 items-center gap-2" title={note ?? undefined}>
      <ResearchProgressBar
        role="meter"
        aria-label={translate('research.rebuttal.assemble.charsUsed', 'Characters used')}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={chars}
        aria-valuetext={note ?? undefined}
        className="h-1.5 flex-1"
        fills={[
          {
            fraction: ratio,
            tone: over ? 'danger' : ratio > 0.9 && !perComment ? 'warning' : 'muted'
          }
        ]}
      />
      <span
        className={cn(
          'shrink-0 text-xs tabular-nums',
          over ? 'font-medium text-destructive' : 'text-muted-foreground'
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
  perComment,
  over,
  missing,
  children,
  translation
}: {
  title: string
  text: string
  chars: number
  limit: number | null
  perComment: boolean
  /** Over a cap that cannot be split (from the assembled reply). */
  over: boolean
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
        <CharMeter chars={chars} limit={limit} perComment={perComment} />
        <Button
          size="xs"
          variant="ghost"
          onClick={() =>
            void window.api.ui.writeClipboardText(text).then(
              () => {
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              },
              (cause: unknown) =>
                toast.error(translate('research.copy.failed', "Couldn't copy"), {
                  description: describeClipboardWriteFailure(cause)
                })
            )
          }
        >
          <CopyCheckIcon copied={copied} />{' '}
          {copied
            ? translate('research.rebuttal.assemble.copied', 'Copied')
            : translate('research.rebuttal.assemble.copy', 'Copy')}
        </Button>
      </header>
      {over && limit !== null ? (
        <p className="mx-4 mt-1 rounded-lg bg-destructive/8 px-3 py-2 text-xs text-destructive">
          {translate(
            'research.rebuttal.assemble.overLimit',
            '{{chars}} characters over the limit. Shorten the answers below or ask the agent to check against limits.',
            { chars: (chars - limit).toLocaleString() }
          )}
        </p>
      ) : perComment && limit !== null && chars > limit ? (
        <p className="mx-4 mt-1 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground dark:bg-muted/40">
          {charLimitNote(chars, { limit, perComment })}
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
