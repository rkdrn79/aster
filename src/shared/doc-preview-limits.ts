// How much an HTML preview reads, on this computer and from a server. Research reports inline
// their plotly data or base64 figures, so 10–80 MB documents are ordinary, not abuse.

const MB = 1024 * 1024

/** The opened document, and any other HTML page it frames. */
export const DOC_PREVIEW_MAX_DOCUMENT_BYTES = 100 * MB
/** What the document loads: images, scripts, styles, fonts, PDFs and data files. */
export const DOC_PREVIEW_MAX_ASSET_BYTES = 200 * MB
/**
 * "Open anyway" still stops here. Past it the page that renders the document runs out of memory,
 * so the reader is offered the editor instead.
 */
export const DOC_PREVIEW_OPEN_ANYWAY_MAX_BYTES = 1024 * MB

/** The most one ranged read of a server's file may ask for; its base64 stays far under a reply. */
export const DOC_PREVIEW_CHUNK_MAX_BYTES = 1024 * 1024
/** What this desktop asks for per read: a multiple of 3, so its base64 has no padding. */
export const DOC_PREVIEW_CHUNK_BYTES = 768 * 1024

/** Smaller loads show the spinner alone: a count that flashes by says nothing. */
export const DOC_PREVIEW_PROGRESS_MIN_BYTES = 2 * MB

const DOCUMENT_EXTENSIONS = new Set(['.html', '.htm', '.xhtml'])

function extensionOf(relativePath: string): string {
  const name = relativePath.slice(relativePath.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot).toLowerCase()
}

/** The ordinary cap for one file of a preview: the document's, or an asset's. */
export function docPreviewByteLimit(relativePath: string, isEntry: boolean): number {
  return isEntry || DOCUMENT_EXTENSIONS.has(extensionOf(relativePath))
    ? DOC_PREVIEW_MAX_DOCUMENT_BYTES
    : DOC_PREVIEW_MAX_ASSET_BYTES
}
