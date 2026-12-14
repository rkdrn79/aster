import { useTranslation } from 'react-i18next'
import { getIntlLocale, translate } from '@/i18n/i18n'

/** The page's name inside a sentence: lower-cased in English ("a new figures chat"), as written
 *  elsewhere in the language, so a name Korean keeps in English is not lower-cased there. */
function pageNoun(title: string): string {
  return getIntlLocale().startsWith('en') ? title.toLowerCase() : title
}

/** What a research chat pane says about its chat: the header's menu, labels and failures. */
export const chatPaneText = {
  /** The chip's note for a chat that is gone, or for a pane with none. */
  missing: (hadChat: boolean) =>
    hadChat
      ? translate('research.chatPane.unavailable', 'Chat unavailable')
      : translate('research.chatPane.noChat', 'No chat connected'),
  noChatYet: () => translate('research.hub.noChat', 'No chat yet'),
  bindFailed: (title: string, cause: unknown) =>
    translate('research.chatPane.bindFailed', '{{title}} chat was not linked. {{reason}}', {
      title,
      reason: String(cause)
    }),
  launchFailed: (title: string, cause: unknown) =>
    translate('research.chatPane.launchFailed', 'The {{title}} could not start. {{reason}}', {
      title: pageNoun(title),
      reason: String(cause)
    }),
  linkFailed: (cause: unknown) =>
    translate('research.chatPane.linkFailed', 'Conversation was not linked. {{reason}}', {
      reason: String(cause)
    }),
  deleteFailed: (cause: unknown) =>
    translate('research.chatPane.deleteFailed', 'Conversation was not deleted. {{reason}}', {
      reason: String(cause)
    }),
  drag: () => translate('research.chatPane.drag', 'Drag this conversation onto an Experiment'),
  optionsFor: (label: string) =>
    translate('research.chatPane.optionsFor', '{{label}} options', { label }),
  options: () => translate('research.chatPane.options', 'Chat options'),
  startNew: (title: string) =>
    translate('research.chatPane.startNew', 'Start a new {{title}} chat', {
      title: pageNoun(title)
    }),
  useExisting: () => translate('research.chatPane.useExisting', 'Use an existing chat'),
  startWith: (title: string) =>
    translate('research.chatPane.startWith', 'Start a {{title}} chat with', {
      title: pageNoun(title)
    }),
  start: () => translate('research.chatPane.start', 'Start a chat'),
  starting: () => translate('research.chatPane.starting', 'Starting agent chat…')
}

/** The pane's text, re-drawn when the language changes: the header's menu and labels are made in
 *  the pane and handed on, so the pane itself has to listen. */
export function useChatPaneText(): typeof chatPaneText {
  useTranslation()
  return chatPaneText
}
