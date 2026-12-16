import type { LibraryPaper } from '../../../../shared/research/research-library'
import { findProjectBibliographyPath } from './research-library-bibtex-import'
import { paperBibtex, paperBibtexKey } from './research-library-citation'
import { readProjectText, writeProjectText } from './research-project-files'

export type BibliographyAddResult =
  | { status: 'added'; path: string; key: string }
  | { status: 'present'; path: string; key: string }
  | { status: 'no-file' }

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Whether a .bib text already has an entry under this key. */
export function bibliographyHasKey(text: string, key: string): boolean {
  return new RegExp(`@\\w+\\s*[{(]\\s*${escapeRegExp(key)}\\s*,`).test(text)
}

/** The .bib text with one more entry at the end, a blank line between it and the last. */
export function bibliographyWithEntry(text: string, entry: string): string {
  const body = text.replace(/\s+$/, '')
  return `${body}${body ? '\n\n' : ''}${entry}\n`
}

/**
 * Adds a paper's BibTeX to the project's bibliography so `\cite{key}` resolves. Only appends, and
 * the write is refused if an agent changed the file in the meantime, so nothing is overwritten.
 */
export async function addPaperToBibliography(paper: LibraryPaper): Promise<BibliographyAddResult> {
  const path = await findProjectBibliographyPath(paper.scope)
  if (!path) {
    return { status: 'no-file' }
  }
  const key = paperBibtexKey(paper)
  const text = await readProjectText(paper.scope, path)
  if (bibliographyHasKey(text, key)) {
    return { status: 'present', path, key }
  }
  await writeProjectText(paper.scope, path, bibliographyWithEntry(text, paperBibtex(paper)), text)
  return { status: 'added', path, key }
}
