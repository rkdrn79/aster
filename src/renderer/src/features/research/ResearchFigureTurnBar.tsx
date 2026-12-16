import { Eye, Undo2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { undoFigureTurn } from './research-figure-agent-actions'
import { figureDiffCount, figureDiffText } from './research-figure-diff'
import { FIGURE_MOD_KEY } from './research-figure-shortcuts'
import {
  dismissFigureTurnBar,
  setFigureTurnChangesShown,
  useFigureTurnEntry
} from './research-figure-turn'
import type { FigureTarget } from './research-figures-export'

const UNDO_KEYS = FIGURE_MOD_KEY === 'Cmd' ? '⌘' : 'Ctrl+'

/**
 * Under the toolbar after an agent turn on this figure:
 * "[Agent] <request> · N added · M changed · K removed [Show changes] [Undo turn] [×]".
 */
export function ResearchFigureTurnBar({
  target
}: {
  target: FigureTarget
}): React.JSX.Element | null {
  const entry = useFigureTurnEntry(target)
  const turn = entry?.turn
  if (
    !entry ||
    !turn?.diff ||
    entry.barDismissed ||
    (turn.phase !== 'done' && turn.phase !== 'stopped')
  ) {
    return null
  }
  const { showChanges } = entry
  const changed = figureDiffCount(turn.diff) > 0
  return (
    <div
      role="region"
      aria-label={translate('research.figures.turn.region', 'Last agent turn')}
      className="research-pane-in flex h-10 shrink-0 items-center gap-2 border-b border-border px-3 text-xs"
    >
      <span className="shrink-0 text-xs font-medium text-foreground">
        {turn.phase === 'stopped'
          ? translate('research.figures.turn.agentStopped', 'Agent (stopped)')
          : translate('research.figures.turn.agent', 'Agent')}
      </span>
      <span className="min-w-0 truncate text-muted-foreground" title={turn.request}>
        {turn.request}
      </span>
      <span className="shrink-0 text-muted-foreground/80 tabular-nums">
        · {figureDiffText(turn.diff)}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {changed ? (
          <>
            <Button
              size="xs"
              variant={showChanges ? 'secondary' : 'ghost'}
              className="h-7"
              aria-pressed={showChanges}
              onClick={() => setFigureTurnChangesShown(target, !showChanges)}
            >
              <Eye aria-hidden /> {translate('research.figures.turn.showChanges', 'Show changes')}
            </Button>
            <Button
              size="xs"
              variant="ghost"
              className="h-7"
              disabled={turn.beforeText === null}
              title={translate(
                'research.figures.turn.undoHint',
                'Put the figure back as it was before this request ({{keys}}Z undoes it too)',
                { keys: UNDO_KEYS }
              )}
              onClick={() => void undoFigureTurn(target)}
            >
              <Undo2 aria-hidden /> {translate('research.figures.turn.undo', 'Undo turn')}
            </Button>
          </>
        ) : null}
        <Button
          size="icon-xs"
          variant="ghost"
          className="size-7"
          aria-label={translate('research.figures.turn.close', 'Close the turn summary')}
          onClick={() => dismissFigureTurnBar(target)}
        >
          <X aria-hidden />
        </Button>
      </span>
    </div>
  )
}
