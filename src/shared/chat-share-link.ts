import { PRODUCT_BRAND, startsWithAcceptedUrlScheme } from './product-brand'

/**
 * `aster://chat/<host>/<workspace>/<sessionId>`: a link to one chat that opens it as a tab in its
 * project's hub. The host is the execution host that owns the chat (`local`, `runtime:<env>`), the
 * workspace its project's id, and each part is percent-encoded because ids carry `:` and `/`.
 */
export type ChatDeepLink = {
  hostId: string
  workspaceId: string
  sessionId: string
}

const PART_LIMIT = 1024
const LINK_PATTERN = /^[a-z][a-z0-9+.-]*:\/\/chat\/([^/?#]+)\/([^/?#]+)\/([^/?#]+)\/?(?:[?#].*)?$/i

function hasControlCharacter(text: string): boolean {
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index)
    if (code < 0x20 || code === 0x7f) {
      return true
    }
  }
  return false
}

function decodePart(part: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(part)
  } catch {
    return null
  }
  const trimmed = decoded.trim()
  return trimmed && trimmed.length <= PART_LIMIT && !hasControlCharacter(trimmed) ? trimmed : null
}

export function chatDeepLink(link: ChatDeepLink): string {
  const parts = [link.hostId, link.workspaceId, link.sessionId].map(encodeURIComponent)
  return `${PRODUCT_BRAND.urlScheme}://chat/${parts.join('/')}`
}

/** The chat a link names, or null for anything that is not a well-formed chat link. */
export function parseChatDeepLink(value: string | null | undefined): ChatDeepLink | null {
  const trimmed = value?.trim() ?? ''
  if (!startsWithAcceptedUrlScheme(trimmed)) {
    return null
  }
  const match = LINK_PATTERN.exec(trimmed)
  if (!match) {
    return null
  }
  const hostId = decodePart(match[1]!)
  const workspaceId = decodePart(match[2]!)
  const sessionId = decodePart(match[3]!)
  return hostId && workspaceId && sessionId ? { hostId, workspaceId, sessionId } : null
}

export function chatDeepLinkFromArguments(argv: readonly string[]): ChatDeepLink | null {
  for (const value of argv) {
    const link = parseChatDeepLink(value)
    if (link) {
      return link
    }
  }
  return null
}
