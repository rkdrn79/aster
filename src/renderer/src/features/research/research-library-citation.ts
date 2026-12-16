import type { LibraryPaper } from '../../../../shared/research/research-library'

type CitablePaper = Pick<
  LibraryPaper,
  'title' | 'authors' | 'year' | 'doi' | 'venue' | 'arxivId' | 'externalUrl'
> &
  Partial<Pick<LibraryPaper, 'bibtexKey'>>

export function paperCitationText(paper: CitablePaper): string {
  const parts = [
    paper.authors?.trim(),
    paper.year ? `(${paper.year})` : null,
    paper.title.trim(),
    paper.venue?.trim()
  ]
    .filter(Boolean)
    .join(' ')
  if (paper.doi) {
    return `${parts}. DOI: ${paper.doi.trim()}`
  }
  return paper.arxivId ? `${parts}. arXiv:${paper.arxivId}` : `${parts}.`
}

function authorList(authors: string | undefined): string[] {
  return (authors ?? '')
    .split(/\s*(?:,|;|\band\b)\s*/)
    .map((name) => name.trim())
    .filter(Boolean)
}

/** "et al." in a author list is BibTeX's `others`; written as a name it would print as one. */
function bibtexAuthors(authors: string | undefined): string {
  return authorList(authors)
    .map((name) => (/^et\s+al\.?$/i.test(name) ? 'others' : bibtexEscape(name)))
    .join(' and ')
}

function bibtexEscape(value: string): string {
  return value.replace(/[{}]/g, '').replace(/([&%$#_])/g, '\\$1')
}

/** The key a paper is cited by: the one its .bib entry has, else one made from author and title. */
export function paperBibtexKey(paper: CitablePaper): string {
  const stored = paper.bibtexKey?.trim()
  if (stored) {
    return stored
  }
  const surname = authorList(paper.authors)[0]?.split(/\s+/).at(-1) ?? 'paper'
  const word =
    paper.title
      .split(/\s+/)
      .map((entry) => entry.replace(/[^\p{L}\p{N}]/gu, ''))
      .find((entry) => entry.length > 3) ?? 'untitled'
  return `${surname}${paper.year ?? ''}${word}`
    .normalize('NFKD')
    .replace(/[^A-Za-z0-9]/g, '')
    .toLowerCase()
}

export function paperBibtex(paper: CitablePaper): string {
  const arxivId = paper.arxivId?.replace(/v\d+$/, '')
  const fields: [string, string | undefined][] = [
    // Why: the inner braces keep the title's capitalization in every BibTeX style.
    ['title', `{${bibtexEscape(paper.title)}}`],
    ['author', bibtexAuthors(paper.authors) || undefined],
    ['year', paper.year?.toString()],
    ['journal', paper.venue && bibtexEscape(paper.venue)],
    ['eprint', arxivId],
    ['archivePrefix', arxivId ? 'arXiv' : undefined],
    ['doi', paper.doi],
    ['url', paper.externalUrl ?? (arxivId ? `https://arxiv.org/abs/${arxivId}` : undefined)]
  ]
  const body = fields
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([name, value]) => `  ${name} = {${value}}`)
    .join(',\n')
  const type = paper.venue && !arxivId ? 'article' : 'misc'
  return `@${type}{${paperBibtexKey(paper)},\n${body}\n}`
}

/** The LaTeX command that cites a paper, as pasted into the manuscript. */
export function paperCiteCommand(paper: CitablePaper): string {
  return `\\cite{${paperBibtexKey(paper)}}`
}

/**
 * One .bib file's text for many papers. Two papers that would share a key (same author, year and
 * first word) get b, c after it, so the file never has duplicate keys.
 */
export function papersBibtexFile(papers: readonly CitablePaper[]): string {
  const used = new Map<string, number>()
  return papers
    .map((paper) => {
      const entry = paperBibtex(paper)
      const key = paperBibtexKey(paper)
      const seen = used.get(key) ?? 0
      used.set(key, seen + 1)
      if (seen === 0) {
        return entry
      }
      const suffix = String.fromCharCode(96 + Math.min(seen + 1, 26))
      return entry.replace(`{${key},`, `{${key}${suffix},`)
    })
    .join('\n\n')
    .concat('\n')
}
