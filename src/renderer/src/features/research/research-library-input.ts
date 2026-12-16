import { parseArxivReference } from '../../../../shared/research/research-library-arxiv'
import { parseDoiReference } from '../../../../shared/research/research-library-doi'
import {
  findPaperMentionsInText,
  paperMentionFromUrl,
  type PaperMention
} from '../../../../shared/research/research-library-mentions'

/**
 * The paper a person's input names: a DOI (`10.x/…`, `doi:…`, a doi.org link), an arXiv ID
 * (`2410.12345`, `arXiv:…`), or a paper link (arXiv, alphaXiv, Hugging Face Papers, OpenReview,
 * ACL Anthology, Semantic Scholar, Papers with Code). Longer text is searched for the first one.
 */
export function paperMentionFromInput(input: string): PaperMention | null {
  const text = input.trim()
  if (!text) {
    return null
  }
  const fromUrl = /^https?:\/\/\S+$/i.test(text) ? paperMentionFromUrl(text) : null
  if (fromUrl) {
    return fromUrl
  }
  // Why a rebuilt citation: a bare ID has no scheme the mention scanner would read as a paper.
  const arxivId = parseArxivReference(text)
  if (arxivId) {
    return findPaperMentionsInText(`arXiv:${arxivId}`)[0] ?? null
  }
  const doi = parseDoiReference(text)
  if (doi) {
    return findPaperMentionsInText(doi)[0] ?? null
  }
  return findPaperMentionsInText(text)[0] ?? null
}

const MAX_PASTED_REFERENCE_CHARS = 400

/**
 * The paper a paste names, when the paste is just a reference: one short line that is a DOI, an
 * arXiv ID or a paper link. Prose that happens to hold a DOI stays a paste into the text.
 */
export function paperMentionFromPaste(text: string): PaperMention | null {
  const line = text.trim()
  if (!line || line.length > MAX_PASTED_REFERENCE_CHARS || /\s/.test(line.replace(/^\w+:\s/, ''))) {
    return null
  }
  const mention = paperMentionFromInput(line)
  return mention && mention.kind !== 'title' ? mention : null
}
