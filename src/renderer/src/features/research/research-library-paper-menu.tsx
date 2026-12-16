// One list of actions for a paper, shown in its right-click menu, its ⋯ menu and the reader's ⋯.
import type { ComponentType, ReactNode } from 'react'
import { toast } from 'sonner'
import {
  BookMarked,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  Pencil,
  Quote,
  Trash2
} from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { getRevealInFileManagerLabel } from '@/lib/reveal-in-file-manager'
import { isWebClientLocation } from '@/lib/web-client-location'
import type { LibraryPaper, PaperReadingStatus } from '../../../../shared/research/research-library'
import { addPaperToBibliography } from './research-library-bibliography-add'
import {
  paperBibtex,
  paperBibtexKey,
  paperCitationText,
  paperCiteCommand
} from './research-library-citation'
import { paperStatusLabel } from './research-library-paper-status'
import { updateLibraryPaper } from './research-library-paper-records'
import {
  downloadLibraryPdf,
  libraryPdfIsOnThisMac,
  openLibraryPdfExternally,
  revealLibraryPdf
} from './research-library-pdf-actions'
import { removePapersWithUndo } from './research-library-remove'
import { copyTextWithToast } from './research-save-to-computer'
import { ProjectWriteConflict } from './research-project-files'

/** The menu pieces of either flavour (right-click or ⋯), so one item list serves both. */
export type PaperMenuParts = {
  Item: ComponentType<{
    onSelect?: (event: Event) => void
    disabled?: boolean
    className?: string
    title?: string
    children: ReactNode
  }>
  Separator: ComponentType
  Shortcut: ComponentType<{ children: ReactNode }>
  Sub: ComponentType<{ children: ReactNode }>
  SubTrigger: ComponentType<{ children: ReactNode }>
  SubContent: ComponentType<{ className?: string; children: ReactNode }>
}

const STATUSES: readonly PaperReadingStatus[] = ['unread', 'reading', 'read']

export async function copyPaperBibtex(paper: LibraryPaper): Promise<void> {
  await copyTextWithToast(paperBibtex(paper), 'BibTeX')
}

export async function copyPaperCite(paper: LibraryPaper): Promise<void> {
  await copyTextWithToast(paperCiteCommand(paper), paperCiteCommand(paper))
}

/** Puts the paper's entry in the project's .bib, so `\cite{key}` works in the manuscript. */
export async function addPaperToProjectBibliography(paper: LibraryPaper): Promise<void> {
  try {
    const result = await addPaperToBibliography(paper)
    if (result.status === 'no-file') {
      toast.error(translate('research.library.bib.noFile', 'This project has no .bib file yet'), {
        description: translate(
          'research.library.bib.noFileHint',
          'Copy the BibTeX and paste it into your bibliography.'
        ),
        action: {
          label: translate('research.library.bib.copyBibtex', 'Copy BibTeX'),
          onClick: () => void copyPaperBibtex(paper)
        }
      })
      return
    }
    const cite = paperCiteCommand(paper)
    const action = {
      label: translate('research.library.bib.copyCite', 'Copy {{cite}}', { cite }),
      onClick: () => void copyTextWithToast(cite, cite)
    }
    if (result.status === 'present') {
      toast(
        translate('research.library.bib.present', 'Already in {{path}} as {{key}}', {
          path: result.path,
          key: result.key
        }),
        { action }
      )
      return
    }
    toast.success(
      translate('research.library.bib.added', 'Added to {{path}} as {{key}}', {
        path: result.path,
        key: result.key
      }),
      { action }
    )
  } catch (cause) {
    toast.error(
      cause instanceof ProjectWriteConflict
        ? translate(
            'research.library.bib.changed',
            'The .bib file changed while saving. Try again.'
          )
        : translate('research.library.bib.addFailed', "Couldn't add it to the .bib file"),
      cause instanceof ProjectWriteConflict ? undefined : { description: String(cause) }
    )
  }
}

async function setStatus(paper: LibraryPaper, status: PaperReadingStatus): Promise<void> {
  try {
    await updateLibraryPaper(paper.id, (current) => ({ ...current, status }))
  } catch (cause) {
    toast.error(translate('research.library.panel.statusFailed', 'Reading status was not saved'), {
      description: String(cause)
    })
  }
}

export function PaperMenuItems({
  parts,
  paper,
  serverReachable = true,
  onOpen,
  onEdit
}: {
  parts: PaperMenuParts
  paper: LibraryPaper
  /** The paper's server answers; a PDF on a server that is not connected cannot be fetched. */
  serverReachable?: boolean
  /** Rows offer Open; the reader, which already shows the paper, does not. */
  onOpen?: () => void
  onEdit?: () => void
}): React.JSX.Element {
  const { Item, Separator, Shortcut, Sub, SubTrigger, SubContent } = parts
  const hasPdf = Boolean(paper.pdfPath)
  const pdfReachable = hasPdf && serverReachable
  const onThisMac = libraryPdfIsOnThisMac(paper)
  const desktop = !isWebClientLocation()
  const sourceUrl = paper.externalUrl
  return (
    <>
      {onOpen ? (
        <Item onSelect={onOpen}>
          <FileText aria-hidden /> {translate('research.library.menu.open', 'Open')}
        </Item>
      ) : null}
      {onOpen ? <Separator /> : null}
      <Item onSelect={() => void copyPaperBibtex(paper)}>
        <Copy aria-hidden /> {translate('research.library.menu.copyBibtex', 'Copy BibTeX')}
      </Item>
      <Item onSelect={() => void copyPaperCite(paper)}>
        <Quote aria-hidden />
        {translate('research.library.menu.copyCite', 'Copy {{cite}}', {
          cite: paperCiteCommand(paper)
        })}
      </Item>
      <Item
        onSelect={() =>
          void copyTextWithToast(
            paperCitationText(paper),
            translate('research.library.menu.citationWhat', 'citation')
          )
        }
      >
        <Copy aria-hidden /> {translate('research.library.menu.copyCitation', 'Copy citation')}
      </Item>
      <Item
        title={translate('research.library.menu.addBibHint', 'Appends the entry as {{key}}', {
          key: paperBibtexKey(paper)
        })}
        onSelect={() => void addPaperToProjectBibliography(paper)}
      >
        <BookMarked aria-hidden />{' '}
        {translate('research.library.menu.addBib', 'Add to bibliography (.bib)')}
      </Item>
      {hasPdf || sourceUrl ? <Separator /> : null}
      {hasPdf && desktop ? (
        <Item disabled={!pdfReachable} onSelect={() => void openLibraryPdfExternally(paper)}>
          <ExternalLink aria-hidden />{' '}
          {translate('research.library.menu.openPdf', 'Open PDF in default app')}
        </Item>
      ) : null}
      {hasPdf && desktop && onThisMac ? (
        <Item onSelect={() => void revealLibraryPdf(paper)}>
          <FolderOpen aria-hidden /> {getRevealInFileManagerLabel()}
        </Item>
      ) : null}
      {hasPdf && desktop ? (
        <Item disabled={!pdfReachable} onSelect={() => void downloadLibraryPdf(paper)}>
          <Download aria-hidden /> {translate('research.library.menu.downloadPdf', 'Download PDF…')}
        </Item>
      ) : null}
      {sourceUrl ? (
        <Item onSelect={() => void window.api.shell.openUrl(sourceUrl)}>
          <ExternalLink aria-hidden />{' '}
          {translate('research.library.menu.openSource', 'Open source page')}
        </Item>
      ) : null}
      {sourceUrl ? (
        <Item
          onSelect={() =>
            void copyTextWithToast(sourceUrl, translate('research.library.menu.linkWhat', 'link'))
          }
        >
          <Link2 aria-hidden /> {translate('research.library.menu.copyLink', 'Copy link')}
        </Item>
      ) : null}
      <Separator />
      <Sub>
        <SubTrigger>
          <Check aria-hidden className="opacity-0" />{' '}
          {translate('research.library.panel.statusLabel', 'Reading status')}
        </SubTrigger>
        <SubContent>
          {STATUSES.map((status) => (
            <Item key={status} onSelect={() => void setStatus(paper, status)}>
              <Check aria-hidden className={paper.status === status ? '' : 'opacity-0'} />{' '}
              {paperStatusLabel(status)}
            </Item>
          ))}
        </SubContent>
      </Sub>
      {onEdit ? (
        <Item onSelect={onEdit}>
          <Pencil aria-hidden /> {translate('research.library.panel.edit', 'Edit')}…
        </Item>
      ) : null}
      <Item className="text-destructive" onSelect={() => void removePapersWithUndo([paper.id])}>
        <Trash2 aria-hidden />{' '}
        {translate('research.library.panel.removeFromLibrary', 'Remove from library')}
        <Shortcut>⌫</Shortcut>
      </Item>
    </>
  )
}
