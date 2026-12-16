import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import {
  localPointLabel,
  type RebuttalPoint,
  type RebuttalReviewer
} from '../../../../research-harness/research-rebuttal-model.mjs'
import { reviewerDisplayName } from '../../../../research-harness/research-rebuttal-assemble.mjs'
import { pointKindLabel, pointTypeLabel, reviewSegments } from './research-rebuttal-highlights'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { RebuttalTranslationBlock } from './ResearchRebuttalTranslation'
import { copyTextWithToast } from './research-save-to-computer'
import type { RebuttalActions } from './use-research-rebuttal-actions'

type PendingConcern = { quote: string; round: number; x: number; y: number }

function ReviewBlock({
  text,
  points
}: {
  text: string
  points: RebuttalPoint[]
}): React.JSX.Element {
  return (
    <>
      {reviewSegments(text, points).map((segment) => {
        if (segment.points.length === 0) {
          return <span key={segment.start}>{segment.text}</span>
        }
        return (
          <span key={segment.start}>
            {segment.starting.map((point) => (
              <button
                key={point.id}
                type="button"
                className="mr-0.5 inline-flex h-4 items-center rounded bg-foreground/6 px-1 align-[1px] font-mono text-3xs leading-none text-muted-foreground transition-colors duration-(--duration-fast) hover:bg-foreground/12 hover:text-foreground"
                title={`${point.id} · ${pointKindLabel(point.kind)} · ${pointTypeLabel(point.type)}${point.summary ? `\n${point.summary}` : ''}`}
                aria-label={translate('research.rebuttal.review.show', 'Show {{id}}', {
                  id: point.id
                })}
                onClick={() => {
                  document
                    .querySelector(`[data-answer-points~="${point.id}"]`)
                    ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
                }}
              >
                {localPointLabel(point.id)}
              </button>
            ))}
            <mark className="rounded-sm bg-annotation-highlight/20 text-foreground">
              {segment.text}
            </mark>
          </span>
        )
      })}
    </>
  )
}

/** The review as written, with its concerns highlighted; select a sentence to add one by hand. */
export function ResearchRebuttalReviewPane({
  snapshot,
  reviewer,
  readOnly,
  actions
}: {
  snapshot: RebuttalSnapshot
  reviewer: RebuttalReviewer
  readOnly: boolean
  actions: RebuttalActions
}): React.JSX.Element {
  const scroller = useRef<HTMLDivElement | null>(null)
  const [pending, setPending] = useState<PendingConcern | null>(null)
  const [error, setError] = useState<string | null>(null)
  const text = snapshot.reviews[reviewer.id] ?? ''
  const reviewPoints = snapshot.bundle.points.filter(
    (point) => point.reviewer === reviewer.id && point.origin === 'review'
  )
  const followUps = snapshot.followUps.filter((entry) => entry.reviewer === reviewer.id)
  const facts = [
    reviewer.rating
      ? translate('research.rebuttal.finish.score', 'Score {{rating}}', { rating: reviewer.rating })
      : null,
    reviewer.confidence
      ? translate('research.rebuttal.finish.confidence', 'Confidence {{confidence}}', {
          confidence: reviewer.confidence
        })
      : null,
    translate('research.rebuttal.review.concerns', '{{count}} concerns', {
      count: reviewPoints.length,
      defaultValue_one: '{{count}} concern'
    })
  ].filter(Boolean)

  function capture(): void {
    const selection = window.getSelection()
    const quote = selection?.toString().trim()
    if (!selection || selection.isCollapsed || !quote || readOnly) {
      return
    }
    const anchor = selection.getRangeAt(0).startContainer.parentElement
    const block = anchor?.closest('[data-review-round]')
    if (!block || !scroller.current?.contains(block)) {
      return
    }
    const rect = selection.getRangeAt(0).getBoundingClientRect()
    setPending({
      quote,
      round: Number(block.getAttribute('data-review-round')) || 1,
      x: Math.min(rect.left, window.innerWidth - 300),
      y: rect.bottom + 6
    })
  }

  useEffect(() => {
    if (!pending) {
      return
    }
    const clear = (event: MouseEvent): void => {
      if (!(event.target instanceof HTMLElement && event.target.closest('[data-add-concern]'))) {
        setPending(null)
      }
    }
    document.addEventListener('mousedown', clear)
    return () => document.removeEventListener('mousedown', clear)
  }, [pending])

  async function add(kind: 'weakness' | 'question' | 'minor'): Promise<void> {
    if (!pending) {
      return
    }
    const failure = await actions.addConcern({
      reviewerId: reviewer.id,
      round: pending.round,
      quote: pending.quote,
      summary: '',
      kind
    })
    setError(failure)
    setPending(null)
    window.getSelection()?.removeAllRanges()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 px-4 pt-2 pb-1">
        <p className="min-w-0 flex-1 truncate text-xs font-medium">
          {reviewerDisplayName(reviewer)}
          <span className="ml-2 font-normal text-muted-foreground">{facts.join(' · ')}</span>
        </p>
        <Button
          size="icon-xs"
          variant="ghost"
          disabled={!text.trim()}
          aria-label={translate('research.rebuttal.reviewer.copyReview', 'Copy the review text')}
          title={translate('research.rebuttal.reviewer.copyReview', 'Copy the review text')}
          onClick={() =>
            void copyTextWithToast(
              [text, ...followUps.map((followUp) => followUp.text)].join('\n\n'),
              translate('research.rebuttal.reviewer.reviewWhat', 'review')
            )
          }
        >
          <Copy aria-hidden />
        </Button>
      </div>
      <div
        ref={scroller}
        data-testid="rebuttal-review-text"
        onMouseUp={capture}
        className="scrollbar-sleek min-h-0 flex-1 space-y-4 overflow-auto px-4 pt-3 pb-8 text-sm leading-6 whitespace-pre-wrap break-words"
      >
        <div data-review-round="1">
          <ReviewBlock text={text} points={reviewPoints.filter((point) => point.round === 1)} />
          {text ? null : (
            <p className="text-muted-foreground">
              {translate('research.rebuttal.review.noText', 'This review has no text yet')}
            </p>
          )}
        </div>
        {/* Why outside the round: selecting translated words must not become a quoted concern. */}
        <RebuttalTranslationBlock tkey={`review:${reviewer.id}`} source={text} />
        {followUps.map((followUp) => (
          <div key={followUp.round} className="space-y-3 rounded-lg bg-muted/50 px-3 py-3">
            <div data-review-round={followUp.round}>
              <p className="mb-1 text-xs font-medium text-muted-foreground">
                {translate('research.rebuttal.review.round', 'Round {{round}}', {
                  round: followUp.round
                })}
              </p>
              <ReviewBlock
                text={followUp.text}
                points={reviewPoints.filter((point) => point.round === followUp.round)}
              />
            </div>
            <RebuttalTranslationBlock
              tkey={`review:${reviewer.id}-round-${followUp.round}`}
              source={followUp.text}
            />
          </div>
        ))}
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
      {pending
        ? createPortal(
            <div
              data-add-concern=""
              role="dialog"
              aria-label={translate(
                'research.rebuttal.review.addAria',
                'Add the selected text as a concern'
              )}
              className="fixed z-[100] flex items-center gap-1 rounded-xl p-1 surface-floating animate-in fade-in-0 zoom-in-95 duration-(--duration-fast) ease-out-quint motion-reduce:zoom-in-100"
              style={{ left: pending.x, top: pending.y }}
            >
              <span className="px-2 text-2xs text-muted-foreground">
                {translate('research.rebuttal.review.addAs', 'Add as')}
              </span>
              {(['weakness', 'question', 'minor'] as const).map((kind) => (
                <Button
                  key={kind}
                  size="xs"
                  variant="ghost"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void add(kind)}
                >
                  {pointKindLabel(kind)}
                </Button>
              ))}
            </div>,
            document.body
          )
        : null}
    </div>
  )
}
