import { chatDeepLinkFromArguments, type ChatDeepLink } from '../../shared/chat-share-link'

/** Holds the newest `aster://chat/…` link the OS handed us until a renderer can open it. */
export class ChatDeepLinkState {
  private pending: ChatDeepLink | null = null

  capture(argv: readonly string[], publish?: (link: ChatDeepLink) => void): boolean {
    const link = chatDeepLinkFromArguments(argv)
    if (!link) {
      return false
    }
    this.pending = link
    publish?.(link)
    return true
  }

  consume(): ChatDeepLink | null {
    const link = this.pending
    this.pending = null
    return link
  }
}
