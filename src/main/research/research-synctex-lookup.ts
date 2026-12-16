/** The three SyncTeX lookups over a parsed map, whether it was read here or from a server. */
import type {
  ResearchSynctexFailure,
  ResearchSynctexPdfResult,
  ResearchSynctexRangesResult,
  ResearchSynctexRect,
  ResearchSynctexSourceResult
} from '../../preload/api/research-synctex-bridge'
import { synctexSourceAt, synctexSourceRanges, type SynctexDocument } from './research-synctex'
import { synctexPdfLocation } from './research-synctex-forward'

/** The unzipped map's cap; a paper's is a few MB. */
export const MAX_SYNCTEX_TEXT_BYTES = 64 * 1024 * 1024

export const COMPILE_IN_ASTER: ResearchSynctexFailure = {
  status: 'unavailable',
  message: 'Compile the PDF in Aster to link it with the TeX.'
}

/** A build's parsed map and how its recorded inputs name the project's .tex files. */
export type SynctexMap = {
  document: SynctexDocument
  /** A recorded input as a workspace-relative .tex path; null for class files and outsiders. */
  texPath: (input: string) => Promise<string | null>
  /** The tags of the inputs that recorded this workspace-relative .tex file. */
  inputsOf: (sourcePath: string) => Promise<ReadonlySet<number>>
  /** Whether a recorded input changed after the build, so its lines may have moved. */
  changedSinceBuild: (input: string, sourcePath: string) => Promise<boolean>
}

/** A call to the project's server that got no answer: it is not connected or did not reply. */
export class SynctexServerOfflineError extends Error {
  constructor(cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'SynctexServerOfflineError'
  }
}

export function synctexErrorResult(error: unknown): ResearchSynctexFailure {
  if (error instanceof SynctexServerOfflineError) {
    return {
      status: 'unavailable',
      reason: 'server-offline',
      message: 'Server not connected. Try again when it is back.'
    }
  }
  return { status: 'error', message: error instanceof Error ? error.message : String(error) }
}

/** The workspace-relative .tex file and line behind a point in the PDF. */
export async function lookupSynctexSource(
  map: SynctexMap,
  pageNumber: number,
  x: number,
  y: number
): Promise<ResearchSynctexSourceResult> {
  const hit = synctexSourceAt(map.document, pageNumber, x, y)
  const sourcePath = hit ? await map.texPath(hit.input) : null
  if (!hit || !sourcePath) {
    return { status: 'no-match', message: 'No manuscript TeX is recorded at that spot.' }
  }
  return { status: 'ok', sourcePath, line: hit.line }
}

/** Line ranges behind selected PDF text, flagged stale when a file changed after the build. */
export async function lookupSynctexRanges(
  map: SynctexMap,
  pageNumber: number,
  rects: readonly ResearchSynctexRect[]
): Promise<ResearchSynctexRangesResult> {
  const ranges: { sourcePath: string; startLine: number; endLine: number }[] = []
  const inputs: string[] = []
  for (const range of synctexSourceRanges(map.document, pageNumber, rects)) {
    const sourcePath = await map.texPath(range.input)
    if (sourcePath) {
      ranges.push({ sourcePath, startLine: range.startLine, endLine: range.endLine })
      inputs.push(range.input)
    }
  }
  if (ranges.length === 0) {
    return { status: 'no-match', message: 'No manuscript TeX is recorded for that text.' }
  }
  const changed = await Promise.all(
    ranges.map((range, index) => map.changedSinceBuild(inputs[index], range.sourcePath))
  )
  return { status: 'ok', ranges, stale: changed.some(Boolean) }
}

/** The PDF page and boxes where a workspace-relative TeX file's line was typeset. */
export async function lookupSynctexPdf(
  map: SynctexMap,
  sourcePath: string,
  line: number
): Promise<ResearchSynctexPdfResult> {
  const inputs = await map.inputsOf(sourcePath)
  const location = inputs.size ? synctexPdfLocation(map.document, inputs, line) : null
  if (!location) {
    return { status: 'no-match', message: 'This TeX file is not in the last PDF build.' }
  }
  return { status: 'ok', ...location }
}
