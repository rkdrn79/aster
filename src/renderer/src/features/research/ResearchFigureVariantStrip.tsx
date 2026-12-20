import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { researchPollInterval, startResearchPacedPoll } from './research-paced-poll'
import { Check, Layers, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { FigureTarget } from './research-figures-export'
import {
  adoptFigureVariant,
  discardFigureVariants,
  readFigureVariants,
  type FigureVariant
} from './research-figure-variants'
import { translate } from '@/i18n/i18n'

const POLL_MS = 2500
const THUMB_PX = 360

type Shown = FigureVariant & { url: string | null }

/**
 * The agent's three variants above the canvas: 1/2/3 previews one, Enter adopts it (the current
 * version stays in History), Esc discards them all.
 */
export function ResearchFigureVariantStrip({
  target
}: {
  target: FigureTarget
}): React.JSX.Element | null {
  const [variants, setVariants] = useState<Shown[]>([])
  const [previewing, setPreviewing] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const stripRef = useRef<HTMLDivElement | null>(null)
  const signature = variants.map((variant) => `${variant.name}:${variant.text.length}`).join('|')
  const signatureRef = useRef('')

  useEffect(() => {
    let live = true
    const poll = async (): Promise<void> => {
      const found = await readFigureVariants(target).catch(() => [])
      const next = found.map((variant) => `${variant.name}:${variant.text.length}`).join('|')
      if (!live || next === signatureRef.current) {
        return
      }
      signatureRef.current = next
      const { figureVersionDataUrl } = await import('./research-figure-history-render')
      const shown = await Promise.all(
        found.map(async (variant) => ({
          ...variant,
          url: await figureVersionDataUrl(variant.text, THUMB_PX).catch(() => null)
        }))
      )
      if (live) {
        setVariants(shown)
      }
    }
    // One read at a time, none while hidden, and on a server no more often than its floor.
    const stop = startResearchPacedPoll(poll, researchPollInterval(target.owner.hostId, POLL_MS), {
      immediately: true
    })
    return () => {
      live = false
      stop()
    }
  }, [target])

  useEffect(() => {
    if (signature) {
      stripRef.current?.focus()
    }
  }, [signature])

  if (!variants.length) {
    return null
  }
  const current = previewing === null ? null : (variants[previewing] ?? null)

  async function adopt(variant: Shown): Promise<void> {
    setBusy(true)
    const failure = await adoptFigureVariant(target, variant)
    setBusy(false)
    if (failure) {
      toast.error(failure)
      return
    }
    toast.success(
      translate('research.figures.variants.adopted', 'Adopted variant {{n}}.', {
        n: variant.name.slice(1)
      }),
      {
        description: translate(
          'research.figures.variants.adoptedBody',
          'The version it replaced is in History.'
        )
      }
    )
    signatureRef.current = ''
    setVariants([])
    setPreviewing(null)
  }

  async function discard(): Promise<void> {
    setBusy(true)
    await discardFigureVariants(target).catch(() => undefined)
    setBusy(false)
    signatureRef.current = ''
    setVariants([])
    setPreviewing(null)
    toast.message(translate('research.figures.variants.discarded', 'Discarded the variants'))
  }

  return (
    <div
      ref={stripRef}
      role="region"
      aria-label={translate('research.figures.variants.region', 'Figure variants')}
      tabIndex={0}
      className="research-pane-in shrink-0 border-b border-border px-3 py-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onKeyDown={(event) => {
        const index = ['1', '2', '3'].indexOf(event.key)
        if (index !== -1 && variants[index]) {
          event.preventDefault()
          setPreviewing(index)
        } else if (event.key === 'Enter' && current) {
          event.preventDefault()
          void adopt(current)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          void discard()
        }
      }}
    >
      <div className="flex items-center gap-2">
        <Layers className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="shrink-0 font-medium">
          {translate('research.figures.variants.title', 'Variants')}
        </span>
        <div
          className="flex min-w-0 items-center gap-2"
          role="group"
          aria-label={translate('research.figures.variants.preview', 'Preview a variant')}
        >
          {variants.map((variant, index) => (
            <button
              key={variant.name}
              type="button"
              aria-pressed={previewing === index}
              aria-label={translate('research.figures.variants.previewN', 'Preview variant {{n}}', {
                n: index + 1
              })}
              className={cn(
                'flex h-12 w-20 items-center justify-center overflow-hidden rounded-lg border bg-white transition-[border-color,box-shadow] duration-(--duration-fast) focus-visible:outline-2 focus-visible:outline-ring',
                previewing === index
                  ? 'border-foreground ring-1 ring-foreground'
                  : 'border-border hover:border-foreground/30 hover:shadow-raised'
              )}
              onClick={() => setPreviewing(previewing === index ? null : index)}
            >
              {variant.url ? (
                <img src={variant.url} alt="" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-muted-foreground">{index + 1}</span>
              )}
            </button>
          ))}
        </div>
        <span className="min-w-0 truncate text-muted-foreground">
          {translate(
            'research.figures.variants.keys',
            '1/2/3 preview · Enter adopt · Esc discard all'
          )}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <Button
            size="xs"
            className="h-7"
            disabled={!current || busy}
            onClick={() => current && void adopt(current)}
          >
            <Check aria-hidden />{' '}
            {current
              ? translate('research.figures.variants.adoptN', 'Adopt {{n}}', {
                  n: (previewing ?? 0) + 1
                })
              : translate('research.figures.variants.adopt', 'Adopt')}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            className="h-7"
            disabled={busy}
            onClick={() => void discard()}
          >
            <Trash2 aria-hidden /> {translate('research.figures.variants.discard', 'Discard all')}
          </Button>
        </span>
      </div>
      {current?.url ? (
        <div className="research-pane-in mt-2 flex h-64 items-center justify-center rounded-xl border border-border bg-white p-2">
          <img
            src={current.url}
            alt={translate('research.figures.variants.alt', 'Variant {{n}}', {
              n: (previewing ?? 0) + 1
            })}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      ) : null}
    </div>
  )
}
