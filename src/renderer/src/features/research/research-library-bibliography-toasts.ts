import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { LibraryScope } from '../../../../shared/research/research-library'
import { importProjectBibliography } from './research-library-bibtex-import'

/**
 * Imports the project's .bib file into the Library and reports what happened as toasts; a failure
 * throws, for the caller to show. `onProgress` gets the PDF counter text, or null when it is done.
 */
export async function importBibliographyWithToasts(
  scope: LibraryScope,
  onProgress: (text: string | null) => void
): Promise<void> {
  const result = await importProjectBibliography(scope, ({ completed, total }) => {
    onProgress(
      total
        ? translate('research.library.page.bibliographyProgress', 'PDFs {{completed}}/{{total}}', {
            completed,
            total
          })
        : null
    )
  })
  toast.success(
    translate(
      'research.library.page.bibliographyImported',
      '{{added}} papers imported · {{downloaded}} PDFs saved from {{path}}',
      { added: result.added, downloaded: result.downloaded, path: result.path }
    )
  )
  if (
    result.failed ||
    result.notAttempted ||
    result.noDownloadSource ||
    result.malformed ||
    result.truncated
  ) {
    toast.warning(
      translate('research.library.page.missingPdfs', 'Some Library papers still have no PDF'),
      {
        description: [
          result.failed
            ? translate('research.library.page.downloadsFailed', '{{failed}} downloads failed', {
                failed: result.failed
              })
            : null,
          result.notAttempted
            ? translate(
                'research.library.page.leftForNextImport',
                '{{left}} left for the next import',
                { left: result.notAttempted }
              )
            : null,
          result.noDownloadSource
            ? translate(
                'research.library.page.noArxivReference',
                '{{citations}} citations have no arXiv PDF reference',
                { citations: result.noDownloadSource }
              )
            : null,
          result.firstFailure,
          result.malformed || result.truncated
            ? translate(
                'research.library.page.bibtexSkipped',
                'Some BibTeX entries could not be imported'
              )
            : null
        ]
          .filter(Boolean)
          .join(' · ')
      }
    )
  }
}
