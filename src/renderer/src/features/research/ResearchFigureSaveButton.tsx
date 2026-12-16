import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'

/** "2s ago", "4m ago", "1h ago". */
export function savedAgoText(elapsedMs: number): string {
  const seconds = Math.max(0, Math.round(elapsedMs / 1000))
  if (seconds < 60) {
    return translate('research.figures.save.secondsAgo', '{{count}}s ago', { count: seconds })
  }
  const minutes = Math.floor(seconds / 60)
  return minutes < 60
    ? translate('research.figures.save.minutesAgo', '{{count}}m ago', { count: minutes })
    : translate('research.figures.save.hoursAgo', '{{count}}h ago', {
        count: Math.floor(minutes / 60)
      })
}

function useSecondTicks(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) {
      return
    }
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

/**
 * The toolbar's save state at a fixed width, so nothing beside it jumps: Save, Saving…, or
 * "Saved · 2s ago". Edits save themselves 1.5 s after they stop; the button saves now.
 */
export function ResearchFigureSaveButton({
  dirty,
  busy,
  savedAt,
  onSave
}: {
  dirty: boolean
  busy: 'saving' | 'exporting' | null
  savedAt: number | null
  onSave: () => void
}): React.JSX.Element {
  const now = useSecondTicks(!dirty && savedAt !== null)
  const label =
    busy === 'saving'
      ? translate('research.figures.save.saving', 'Saving…')
      : busy === 'exporting'
        ? translate('research.figures.save.exporting', 'Exporting…')
        : dirty
          ? translate('research.figures.save.save', 'Save')
          : savedAt === null
            ? translate('research.figures.ui.FigureSaveButton.cbdae975', 'Saved')
            : translate('research.figures.save.savedAgo', 'Saved · {{when}}', {
                when: savedAgoText(Math.max(0, now - savedAt))
              })
  return (
    <Button
      size="xs"
      variant={dirty ? 'secondary' : 'ghost'}
      disabled={busy !== null}
      className="h-7 w-36 shrink-0 justify-start"
      aria-label={
        dirty
          ? translate(
              'research.figures.ui.FigureSaveButton.b03ec1f7',
              'Save now (edits also save by themselves)'
            )
          : label
      }
      title={
        dirty
          ? translate(
              'research.figures.ui.FigureSaveButton.c76030f2',
              'Edits save by themselves after 1.5 s; ⌘S saves now'
            )
          : translate('research.figures.ui.FigureSaveButton.cbdae975', 'Saved')
      }
      onClick={onSave}
    >
      <Save aria-hidden />
      <span className="truncate tabular-nums">{label}</span>
    </Button>
  )
}
