import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { LibraryPaper, PaperHighlight } from '../../../../shared/research/research-library'
import { removeLibraryPapers } from './research-library-add'
import { useResearchLibrary } from './research-library-store'

/** Puts removed papers back with their highlights; a paper that came back another way is kept once. */
export async function restoreLibraryPapers(
  papers: readonly LibraryPaper[],
  highlights: readonly PaperHighlight[]
): Promise<void> {
  await useResearchLibrary.getState().update((current) => {
    const havePaper = new Set(current.papers.map((paper) => paper.id))
    const haveHighlight = new Set(current.highlights.map((highlight) => highlight.id))
    return {
      ...current,
      papers: [...current.papers, ...papers.filter((paper) => !havePaper.has(paper.id))],
      highlights: [
        ...current.highlights,
        ...highlights.filter((highlight) => !haveHighlight.has(highlight.id))
      ]
    }
  })
}

/**
 * Removes papers and their highlights, then offers Undo in a toast instead of asking first. The
 * notes and highlights are the person's work, so Undo brings them all back; the PDF file never moves.
 */
export async function removePapersWithUndo(paperIds: readonly string[]): Promise<boolean> {
  const wanted = new Set(paperIds)
  const document = useResearchLibrary.getState().document
  const papers = (document?.papers ?? []).filter((paper) => wanted.has(paper.id))
  const highlights = (document?.highlights ?? []).filter((highlight) =>
    wanted.has(highlight.paperId)
  )
  if (!papers.length) {
    return false
  }
  try {
    await removeLibraryPapers(papers.map((paper) => paper.id))
  } catch (cause) {
    toast.error(translate('research.library.panel.removeFailed', 'Paper was not removed'), {
      description: String(cause)
    })
    return false
  }
  toast(
    papers.length === 1
      ? translate('research.library.remove.removedOne', 'Removed “{{title}}”', {
          title: papers[0].title.length > 60 ? `${papers[0].title.slice(0, 57)}…` : papers[0].title
        })
      : translate('research.library.remove.removedMany', 'Removed {{count}} papers', {
          count: papers.length
        }),
    {
      // Why only then: a bare paper has nothing else to lose, and the line would be noise.
      ...(highlights.length || papers.some((paper) => paper.notes)
        ? {
            description: translate(
              'research.library.remove.keepsPdf',
              'Its notes and highlights went with it. The PDF file stays in the project.'
            )
          }
        : {}),
      action: {
        label: translate('research.library.remove.undo', 'Undo'),
        onClick: () =>
          void restoreLibraryPapers(papers, highlights).catch((cause: unknown) =>
            toast.error(translate('research.library.remove.undoFailed', "Couldn't bring it back"), {
              description: String(cause)
            })
          )
      }
    }
  )
  return true
}
