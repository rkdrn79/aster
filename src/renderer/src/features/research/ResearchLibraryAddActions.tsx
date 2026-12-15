import { BookOpen, ChevronDown, Download, FileUp, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'

/** The Library's ways to add a paper: buttons on the page, one Add menu in a hub panel's tab bar. */
export function ResearchLibraryAddActions({
  compact,
  canImportFiles,
  importingBibliography,
  bibliographyProgress,
  onManual,
  onImportBibliography,
  onImportPdf,
  onArxiv
}: {
  compact: boolean
  canImportFiles: boolean
  importingBibliography: boolean
  bibliographyProgress: string | null
  onManual: () => void
  onImportBibliography: () => void
  onImportPdf: () => void
  onArxiv: () => void
}): React.JSX.Element {
  if (compact) {
    // Why one menu: in a panel the four ways to add a paper share the tab bar's room.
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="bar" variant="ghost">
            <Plus aria-hidden />
            {bibliographyProgress ??
              (importingBibliography ? 'Importing…' : translate('research.library.add', 'Add'))}
            <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem onSelect={onArxiv}>
            <Download aria-hidden /> Add from arXiv
          </DropdownMenuItem>
          {canImportFiles ? (
            <DropdownMenuItem onSelect={onImportPdf}>
              <FileUp aria-hidden /> Import PDF
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem disabled={importingBibliography} onSelect={onImportBibliography}>
            <BookOpen aria-hidden /> Import BibTeX
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onManual}>
            <Plus aria-hidden /> Manual
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }
  return (
    <>
      <Button size="sm" variant="ghost" onClick={onManual}>
        <Plus aria-hidden /> Manual
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={importingBibliography}
        onClick={onImportBibliography}
      >
        <BookOpen aria-hidden />
        {bibliographyProgress ?? (importingBibliography ? 'Importing…' : 'Import BibTeX')}
      </Button>
      {canImportFiles ? (
        <Button size="sm" variant="outline" onClick={onImportPdf}>
          <FileUp aria-hidden /> Import PDF
        </Button>
      ) : null}
      <Button size="sm" onClick={onArxiv}>
        <Download aria-hidden /> Add from arXiv
      </Button>
    </>
  )
}
