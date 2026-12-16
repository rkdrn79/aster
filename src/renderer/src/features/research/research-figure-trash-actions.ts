import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { useFigureEditorHandle } from './research-figure-editor-handle'
import { adoptFigure, restoreFigure, trashFigure } from './research-figure-file-actions'
import { figureMoveBlockedMessage, figureRenameBlocked } from './research-figure-rename-guard'
import { forgetFigureTurn } from './research-figure-turn'
import { restoreDeletedFigureChat, unbindDeletedFigure } from './research-figures-agent-session'
import { refreshFigureList, selectFigure } from './research-figures-store'
import type { ProjectFileOwner } from './research-project-files'

/** What the list's figure actions need to know about the figure they act on. */
export type FigureActionTarget = {
  slug: string
  title: string | null
  usages: readonly number[]
  /** The figure's own folder. */
  folder: string
  /** The paper's copy, for a figure published from the working folder; null otherwise. */
  paperCopy: string | null
}

export function figureActionErrorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export function undoFailedText(cause: unknown): string {
  return translate('research.figures.actions.undoFailed', 'Undo failed. {{reason}}', {
    reason: figureActionErrorText(cause)
  })
}

/** Saves the figure first when it is open with edits, so a rename or delete never loses them. */
export async function saveFigureIfOpen(slug: string): Promise<boolean> {
  const handle = useFigureEditorHandle.getState().handle
  return handle && handle.target.slug === slug ? handle.save() : true
}

/** Moves a figure to the project trash with an Undo toast; a figure open with edits is saved first. */
export async function trashFigureWithUndo(
  owner: ProjectFileOwner,
  target: FigureActionTarget,
  removePaperCopy = false
): Promise<void> {
  if (!(await saveFigureIfOpen(target.slug))) {
    return
  }
  const { folder: figureFolder, slug } = target
  try {
    const moves = await trashFigure(
      owner,
      { folder: figureFolder, slug },
      removePaperCopy ? target.paperCopy : null
    )
    // Why after the move: a figure that could not be trashed keeps its chat.
    const chat = await unbindDeletedFigure(owner, target.slug).catch(() => null)
    forgetFigureTurn({ owner, folder: figureFolder, slug })
    await refreshFigureList(owner)
    toast(
      translate('research.figures.actions.trashed', 'Moved “{{title}}” to the project trash.', {
        title: target.title ?? target.slug
      }),
      {
        action: {
          label: translate('research.figures.actions.undo', 'Undo'),
          onClick: () =>
            void restoreFigure(owner, moves)
              .then(async () => {
                selectFigure(owner, { kind: 'figure', slug: target.slug })
                await refreshFigureList(owner)
                if (chat) {
                  await restoreDeletedFigureChat(owner, target.slug, chat)
                }
              })
              .catch((cause: unknown) => toast.error(undoFailedText(cause)))
        }
      }
    )
  } catch (cause) {
    toast.error(
      translate('research.figures.actions.notDeleted', 'The figure was not deleted. {{reason}}', {
        reason: figureActionErrorText(cause)
      })
    )
  }
}

/** Moves an older figure into the working folder with an Undo toast. */
export async function adoptFigureWithUndo(
  owner: ProjectFileOwner,
  target: FigureActionTarget,
  place: { folder: string | null; manuscript: string | null }
): Promise<void> {
  const { folder, manuscript } = place
  // Why here too: the agent can start between opening the menu and choosing the item.
  if (figureRenameBlocked(owner, target.slug)) {
    toast.error(figureMoveBlockedMessage())
    return
  }
  if (!folder || !manuscript || !(await saveFigureIfOpen(target.slug))) {
    return
  }
  try {
    const undo = await adoptFigure(
      owner,
      { folder: target.folder, slug: target.slug },
      { workFolder: folder, manuscript }
    )
    await refreshFigureList(owner)
    toast.success(
      translate(
        'research.figures.actions.moved',
        'Moved to {{folder}}. The paper keeps its PDF until you update it.',
        { folder }
      ),
      {
        action: {
          label: translate('research.figures.actions.undo', 'Undo'),
          onClick: () =>
            void undo()
              .then(() => refreshFigureList(owner))
              .catch((cause: unknown) => toast.error(undoFailedText(cause)))
        }
      }
    )
  } catch (cause) {
    toast.error(
      translate('research.figures.actions.notMoved', 'The figure was not moved. {{reason}}', {
        reason: figureActionErrorText(cause)
      })
    )
  }
}
