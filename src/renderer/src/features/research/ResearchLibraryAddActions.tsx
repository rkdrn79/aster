import { BookOpen, ChevronDown, Copy, Download, Ellipsis, FileUp, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { ResearchEmptyState, ResearchPageBody } from './ResearchPageLayout'

/** What the Add actions need to explain why a PDF file cannot be imported on a server project. */
const importPdfBlockedText = (): string =>
  translate(
    'research.library.actions.importPdfLocalOnly',
    'Importing a PDF file works for projects on this computer. On a server, add the paper by DOI, arXiv ID or link; an arXiv PDF downloads onto the server.'
  )

/** "⋯" for the whole library: BibTeX out, for the papers the list shows now. */
function ResearchLibraryMoreMenu({
  shownCount,
  onCopyBibtex,
  onSaveBibtex
}: {
  shownCount: number
  onCopyBibtex: () => void
  onSaveBibtex: () => void
}): React.JSX.Element {
  const count = translate('research.library.export.count', '{{count}} papers', {
    count: shownCount,
    defaultValue_one: '{{count}} paper'
  })
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={translate('research.library.export.more', 'More library actions')}
          disabled={shownCount === 0}
        >
          <Ellipsis aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuItem onSelect={onCopyBibtex}>
          <Copy aria-hidden />
          {translate('research.library.export.copyBibtex', 'Copy BibTeX for {{papers}}', {
            papers: count
          })}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onSaveBibtex}>
          <Download aria-hidden />
          {translate('research.library.export.saveBibtex', 'Save BibTeX for {{papers}}…', {
            papers: count
          })}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The Library's ways to add a paper: buttons on the page, one Add menu in a hub panel's tab bar. */
export function ResearchLibraryAddActions({
  compact,
  canImportFiles,
  importingBibliography,
  bibliographyProgress,
  shownCount,
  onManual,
  onImportBibliography,
  onImportPdf,
  onAdd,
  onCopyBibtex,
  onSaveBibtex
}: {
  compact: boolean
  canImportFiles: boolean
  importingBibliography: boolean
  bibliographyProgress: string | null
  /** Papers the list shows now (the BibTeX export covers these). */
  shownCount: number
  onManual: () => void
  onImportBibliography: () => void
  onImportPdf: () => void
  onAdd: () => void
  onCopyBibtex: () => void
  onSaveBibtex: () => void
}): React.JSX.Element {
  const more = (
    <ResearchLibraryMoreMenu
      shownCount={shownCount}
      onCopyBibtex={onCopyBibtex}
      onSaveBibtex={onSaveBibtex}
    />
  )
  if (compact) {
    // Why one menu: in a panel the four ways to add a paper share the tab bar's room.
    return (
      <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="bar" variant="ghost">
              <Plus aria-hidden />
              {bibliographyProgress ??
                (importingBibliography
                  ? translate('research.library.actions.importing', 'Importing…')
                  : translate('research.library.add', 'Add'))}
              <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuItem onSelect={onAdd}>
              <Download aria-hidden />{' '}
              {translate('research.library.actions.addPaper', 'Add by DOI, arXiv or link')}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canImportFiles}
              title={canImportFiles ? undefined : importPdfBlockedText()}
              onSelect={onImportPdf}
            >
              <FileUp aria-hidden /> {translate('research.library.actions.importPdf', 'Import PDF')}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={importingBibliography} onSelect={onImportBibliography}>
              <BookOpen aria-hidden />{' '}
              {translate('research.library.actions.importBibtex', 'Import BibTeX')}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onManual}>
              <Plus aria-hidden /> {translate('research.library.actions.manual', 'Manual')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {more}
      </>
    )
  }
  return (
    <>
      <Button size="sm" variant="ghost" onClick={onManual}>
        <Plus aria-hidden /> {translate('research.library.actions.manual', 'Manual')}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={importingBibliography}
        onClick={onImportBibliography}
      >
        <BookOpen aria-hidden />
        {bibliographyProgress ??
          (importingBibliography
            ? translate('research.library.actions.importing', 'Importing…')
            : translate('research.library.actions.importBibtex', 'Import BibTeX'))}
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={!canImportFiles}
        title={canImportFiles ? undefined : importPdfBlockedText()}
        onClick={onImportPdf}
      >
        <FileUp aria-hidden /> {translate('research.library.actions.importPdf', 'Import PDF')}
      </Button>
      <Button size="sm" onClick={onAdd}>
        <Download aria-hidden />{' '}
        {translate('research.library.actions.addPaper', 'Add by DOI, arXiv or link')}
      </Button>
      {more}
    </>
  )
}

/** What the Library shows with no papers: how to add the first ones. */
export function ResearchLibraryEmptyPapers({
  canImportFiles,
  onAdd,
  onImportPdf
}: {
  canImportFiles: boolean
  onAdd: () => void
  onImportPdf: () => void
}): React.JSX.Element {
  return (
    <ResearchPageBody>
      <ResearchEmptyState
        icon={BookOpen}
        title={translate('research.library.page.emptyTitle', 'No papers yet')}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={onAdd}>
              <Download aria-hidden />{' '}
              {translate('research.library.actions.addPaper', 'Add by DOI, arXiv or link')}
            </Button>
            {canImportFiles ? (
              <Button size="sm" variant="outline" onClick={onImportPdf}>
                <FileUp aria-hidden />{' '}
                {translate('research.library.actions.importPdf', 'Import PDF')}
              </Button>
            ) : null}
          </div>
        }
      >
        {translate(
          'research.library.page.emptyHintPaste',
          'Paste a DOI, an arXiv ID or a paper link here, or drop a PDF. Aster looks it up and keeps the PDF in the project.'
        )}
        {canImportFiles ? null : <span className="mt-1 block">{importPdfBlockedText()}</span>}
      </ResearchEmptyState>
    </ResearchPageBody>
  )
}

/** Rows where the list will land, so nothing jumps when the Library finishes loading. */
export function ResearchLibraryLoading(): React.JSX.Element {
  return (
    <div
      aria-busy
      aria-label={translate('research.window.loading', 'Loading…')}
      className="space-y-2 p-3"
    >
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="h-[84px] rounded-lg bg-muted/60 motion-safe:animate-pulse" />
      ))}
    </div>
  )
}

/** Shown over the Library while a file is dragged across it. */
export function ResearchLibraryDropHint(): React.JSX.Element {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-xl border border-dashed border-ring bg-background/85 text-sm text-muted-foreground"
    >
      <FileUp className="mr-2 size-4" aria-hidden />
      {translate('research.library.drop.hint', 'Drop a PDF to add it to the Library')}
    </div>
  )
}
