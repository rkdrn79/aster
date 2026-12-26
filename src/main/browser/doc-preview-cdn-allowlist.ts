/**
 * The one way a previewed document reaches the network: scripts, stylesheets and fonts from the
 * CDNs research reports load plotly, Chart.js and Google Fonts from. A fixed list, https only.
 * Nothing else changes: `connect-src 'self'` still keeps fetch, XHR, beacons and sockets on the
 * grant, images stay in-grant, and the session refuses every other request.
 */
export const DOC_PREVIEW_CDN_HOSTS: readonly string[] = [
  'cdn.plot.ly',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'cdnjs.cloudflare.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com'
]

/** The CSP source list the script, style and font directives add: these hosts, https only. */
export const DOC_PREVIEW_CDN_SOURCES = DOC_PREVIEW_CDN_HOSTS.map((host) => `https://${host}`).join(
  ' '
)

/** Electron's names for what a `<script>`, a stylesheet and a web font load as. */
const CDN_RESOURCE_TYPES = new Set(['script', 'stylesheet', 'font'])

/**
 * Whether the session may carry a request off-machine: a script, stylesheet or font from a listed
 * host, over https on its default port. Why the type too: the CSP is the document's own promise,
 * and this is the session holding it to that promise if an element slips past it.
 */
export function isAllowedDocPreviewCdnRequest(
  url: string,
  resourceType: string | undefined
): boolean {
  if (!resourceType || !CDN_RESOURCE_TYPES.has(resourceType)) {
    return false
  }
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  return (
    parsed.protocol === 'https:' &&
    parsed.port === '' &&
    parsed.username === '' &&
    parsed.password === '' &&
    DOC_PREVIEW_CDN_HOSTS.includes(parsed.hostname)
  )
}
