import { useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  figureFilePaths,
  figureSlug
} from '../../../../research-harness/research-figures-model.mjs'
import type { RenameRequest } from './ResearchFigureListDialogs'
import type { FigureItemAction } from './ResearchFigureListItem'
import { copyTextWithToast } from './research-save-to-computer'
import {
  adoptFigureWithUndo,
  figureActionErrorText,
  saveFigureIfOpen,
  trashFigureWithUndo,
  type FigureActionTarget
} from './research-figure-trash-actions'
import {
  duplicateFigure,
  figureIncludeLine,
  figureScriptExists,
  figureScriptPath,
  openProjectFileInEditor,
  renameFigure,
  revealFigure
} from './research-figure-file-actions'
import {
  FigurePublishConflict,
  publishListedFigure,
  toastPublishConflict,
  toastPublished
} from './research-figure-publish'
import { uniqueFigureSlug } from './research-figure-list-model'
import { figureRenameBlockedMessage, figureRenameBlocked } from './research-figure-rename-guard'
import { moveFigureTurn } from './research-figure-turn'
import { renameFigureAgentChat } from './research-figures-agent-session'
import { refreshFigureList, selectFigure, useResearchFigures } from './research-figures-store'
import { projectAbsolutePath, type ProjectFileOwner } from './research-project-files'
import { figuresFolderUnknownText } from './research-figure-texts'

type Target = FigureActionTarget

/** The list's figure menu: rename, duplicate, delete with undo, reveal, copy, open script. */
export function useFigureListActions(input: {
  owner: ProjectFileOwner
  folder: string | null
  manuscript: string | null
  taken: ReadonlySet<string>
}) {
  const { owner, folder, manuscript, taken } = input
  const [updating, setUpdating] = useState<string | null>(null)
  const [rename, setRename] = useState<RenameRequest | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Target | null>(null)

  /** "Update in paper" and "Paper copy missing": publishes the figure as it is now. */
  async function updateInPaper(target: Target, replace = false): Promise<void> {
    if (!manuscript) {
      return
    }
    const files = { folder: target.folder, slug: target.slug }
    setUpdating(target.slug)
    try {
      const result = await publishListedFigure(owner, files, manuscript, replace)
      await refreshFigureList(owner).catch(() => undefined)
      toastPublished(result, 'updated')
    } catch (cause) {
      if (cause instanceof FigurePublishConflict) {
        toastPublishConflict(cause, () => updateInPaper(target, true))
      } else {
        toast.error(
          translate(
            'research.figures.actions.notUpdated',
            'The paper was not updated. {{reason}}',
            {
              reason: figureActionErrorText(cause)
            }
          )
        )
      }
    } finally {
      setUpdating(null)
    }
  }

  async function run(action: FigureItemAction, target: Target): Promise<void> {
    if (!folder) {
      return
    }
    const files = { folder: target.folder, slug: target.slug }
    switch (action) {
      case 'rename':
        setRename({ ...target, manuscript, published: target.paperCopy !== null })
        return
      case 'delete':
        if (target.usages.length || target.paperCopy) {
          setConfirmDelete(target)
        } else {
          await trashFigureWithUndo(owner, target)
        }
        return
      case 'duplicate': {
        const slug = uniqueFigureSlug(target.slug, taken)
        try {
          await saveFigureIfOpen(target.slug)
          await duplicateFigure(owner, files, slug, folder)
          selectFigure(owner, { kind: 'figure', slug })
          await refreshFigureList(owner)
        } catch (cause) {
          toast.error(
            translate(
              'research.figures.actions.notDuplicated',
              'The figure was not duplicated. {{reason}}',
              { reason: figureActionErrorText(cause) }
            )
          )
        }
        return
      }
      case 'reveal':
        await revealFigure(owner, files)
        return
      case 'copy-path':
        await copyTextWithToast(
          projectAbsolutePath(owner, figureFilePaths(target.folder, target.slug).scene),
          translate('research.figures.actions.filePath', 'file path')
        )
        return
      case 'include':
        await window.api.ui.writeClipboardText(figureIncludeLine(target.slug))
        toast.success(
          target.folder === folder && !target.paperCopy
            ? translate(
                'research.figures.actions.includeCopiedHint',
                '\\includegraphics line copied. Use in paper puts the PDF there.'
              )
            : translate('research.figures.actions.includeCopied', '\\includegraphics line copied.')
        )
        return
      case 'adopt':
        await adoptFigureWithUndo(owner, target, { folder, manuscript })
        return
      case 'script':
        if (await figureScriptExists(owner, files)) {
          openProjectFileInEditor(owner, figureScriptPath(target.folder, target.slug))
        } else {
          toast(
            translate(
              'research.figures.actions.noScript',
              'This figure has no script yet; the agent writes one when it draws.'
            )
          )
        }
    }
  }

  async function submitRename(next: {
    slug: string
    title: string | null
    updateManuscript: boolean
  }): Promise<string | null> {
    if (!folder || !rename) {
      return figuresFolderUnknownText()
    }
    const from = rename.slug
    // Why here too: the agent can start while this dialog is open.
    if (figureRenameBlocked(owner, from)) {
      return figureRenameBlockedMessage()
    }
    if (!(await saveFigureIfOpen(from))) {
      return translate(
        'research.figures.actions.saveFirst',
        'The figure could not be saved first. Resolve the message on the canvas.'
      )
    }
    const open = useResearchFigures.getState().selected
    const wasOpen = open?.kind === 'figure' && open.slug === from
    try {
      const updated = await renameFigure(
        owner,
        { folder: rename.folder, slug: from },
        {
          slug: next.slug || figureSlug(next.title ?? from),
          title: next.title,
          manuscript: next.updateManuscript ? manuscript : null,
          published: rename.published ? manuscript : null
        }
      )
      moveFigureTurn({ owner, folder: rename.folder, slug: from }, next.slug)
      await renameFigureAgentChat(
        owner,
        { slug: from, title: rename.title },
        { slug: next.slug, title: next.title }
      ).catch((cause: unknown) =>
        toast.error(
          translate(
            'research.figures.actions.chatNotMoved',
            "The figure's chat was not moved to its new name. {{reason}}",
            { reason: figureActionErrorText(cause) }
          )
        )
      )
      if (wasOpen) {
        selectFigure(owner, { kind: 'figure', slug: next.slug })
      }
      await refreshFigureList(owner)
      setRename(null)
      if (updated) {
        toast.success(
          translate(
            'research.figures.actions.renamedLines',
            'Renamed; updated {{count}} \\includegraphics lines.',
            {
              count: updated,
              defaultValue_one: 'Renamed; updated {{count}} \\includegraphics line.'
            }
          )
        )
      }
      return null
    } catch (cause) {
      return translate(
        'research.figures.actions.notRenamed',
        'The figure was not renamed. {{reason}}',
        { reason: figureActionErrorText(cause) }
      )
    }
  }

  return {
    run: (action: FigureItemAction, target: Target) => void run(action, target),
    updating,
    updateInPaper: (target: Target) => void updateInPaper(target),
    rename,
    closeRename: () => setRename(null),
    submitRename,
    confirmDelete,
    closeDelete: () => setConfirmDelete(null),
    deleteConfirmed: (removePaperCopy: boolean) => {
      const target = confirmDelete
      setConfirmDelete(null)
      if (target) {
        void trashFigureWithUndo(owner, target, removePaperCopy)
      }
    }
  }
}
