/**
 * Links an agent writes so the person can open a project panel: `aster://panel/<kind>?target=…`.
 * Aster's chat renders them as chips and opens the panel only on a click; nothing opens on its own.
 */
export const ASTER_PANEL_KINDS = [
  'manuscript',
  'figures',
  'runs',
  'graph',
  'experiment',
  'library',
  'rebuttal',
  'memory',
  'files',
  'terminal',
  'changes',
  'editor'
] as const

export type AsterPanelKind = (typeof ASTER_PANEL_KINDS)[number]

export type AsterPanelLink = { kind: AsterPanelKind; target?: string }

const PANEL_LINK_PREFIX = 'aster://panel/'
const TARGET_LIMIT = 512

export function isAsterPanelKind(value: unknown): value is AsterPanelKind {
  return typeof value === 'string' && ASTER_PANEL_KINDS.some((kind) => kind === value)
}

/** The panel a link opens, or null for anything that is not a well-formed panel link. */
export function parseAsterPanelLink(href: string | null | undefined): AsterPanelLink | null {
  const trimmed = href?.trim() ?? ''
  if (!trimmed.toLowerCase().startsWith(PANEL_LINK_PREFIX)) {
    return null
  }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  if (url.protocol !== 'aster:' || url.hostname.toLowerCase() !== 'panel') {
    return null
  }
  let kind: string
  try {
    kind = decodeURIComponent(url.pathname.replace(/^\/+|\/+$/g, '')).toLowerCase()
  } catch {
    return null
  }
  if (kind === 'experiments') {
    // Why: the Runs panel is named Experiments now; old `runs` links and the new name both open it.
    kind = 'runs'
  }
  if (!isAsterPanelKind(kind)) {
    return null
  }
  const target = url.searchParams.get('target')?.trim().slice(0, TARGET_LIMIT)
  return target ? { kind, target } : { kind }
}

export function isAsterPanelHref(href: string | null | undefined): boolean {
  return parseAsterPanelLink(href) !== null
}

export function asterPanelLinkHref(link: AsterPanelLink): string {
  const base = `${PANEL_LINK_PREFIX}${link.kind}`
  return link.target ? `${base}?target=${encodeURIComponent(link.target)}` : base
}
