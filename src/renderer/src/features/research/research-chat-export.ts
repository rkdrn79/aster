import { toast } from 'sonner'
import type { Tab } from '../../../../shared/tab-types'
import { translate } from '@/i18n/i18n'
import { saveBlobToComputer } from '@/lib/image-save-copy'
import { useAppStore } from '@/store'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/structured-agent-session-owner'
import { getStructuredAgentSessionReadOwner } from '@/components/native-chat/structured-agent-session-read-owner'
import { projectStructuredAgentSessionMessages } from '@/components/native-chat/structured-agent-session-message-projection'
import { researchChatAgentLabel } from './research-chat-agent'
import { researchChatDisplayTitle } from './research-chat-label'
import {
  researchChatExportFileName,
  researchChatTranscriptMarkdown
} from './research-chat-transcript-markdown'

/** Older pages read for one export; a page is up to the host's history limit. */
const MAX_OLDER_PAGES = 200
const FIRST_READ_TIMEOUT_MS = 15_000

function waitForFirstRead(
  isCurrent: () => boolean,
  subscribe: (listener: () => void) => () => void
): Promise<void> {
  if (isCurrent()) {
    return Promise.resolve()
  }
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      stop()
      reject(
        new Error(translate('research.chatExport.notLoaded', 'The chat did not load in time.'))
      )
    }, FIRST_READ_TIMEOUT_MS)
    const stop = subscribe(() => {
      if (isCurrent()) {
        window.clearTimeout(timer)
        stop()
        resolve()
      }
    })
  })
}

/** The whole chat as Markdown, older history paged in first. Null when the chat has no host. */
export async function researchChatMarkdown(tab: Tab): Promise<string | null> {
  const sessionId = tab.entityId
  const target = structuredAgentSessionTargetForHost(
    structuredAgentSessionOwnerForTab(useAppStore.getState(), tab)
  )
  if (tab.contentType !== 'agent-session' || !sessionId || !target) {
    return null
  }
  const reader = getStructuredAgentSessionReadOwner(sessionId, target)
  const release = reader.activate()
  try {
    await waitForFirstRead(() => reader.getSnapshot().current, reader.subscribe)
    for (let page = 0; page < MAX_OLDER_PAGES; page += 1) {
      if ((await reader.loadOlder()) !== 'applied') {
        break
      }
    }
    const { state } = reader.getSnapshot()
    const messages = projectStructuredAgentSessionMessages(state.items, [], state.submissions)
    return researchChatTranscriptMarkdown(messages, {
      title: researchChatDisplayTitle(tab),
      agentLabel: researchChatAgentLabel(tab) ?? translate('research.chatExport.agent', 'Agent'),
      personLabel: translate('research.chatExport.you', 'You'),
      exportedAt: new Date(),
      ...(state.hasOlder
        ? {
            truncatedNote: translate(
              'research.chatExport.truncated',
              'Earlier messages of this long chat are not included.'
            )
          }
        : {})
    })
  } finally {
    release()
  }
}

/** "Export as Markdown…": the save dialog opens in the folder used last (first ~/Downloads). */
export async function exportResearchChatMarkdown(tab: Tab): Promise<void> {
  try {
    const markdown = await researchChatMarkdown(tab)
    if (markdown === null) {
      toast.error(translate('research.chatExport.unavailable', "This chat can't be exported."))
      return
    }
    const result = await saveBlobToComputer(
      new Blob([markdown], { type: 'text/markdown' }),
      researchChatExportFileName(researchChatDisplayTitle(tab))
    )
    if (!result.canceled) {
      toast.success(
        translate('research.chatExport.saved', 'Saved to {{path}}', {
          path: result.destinationPath
        })
      )
    }
  } catch (error) {
    toast.error(translate('research.chatExport.failed', "Couldn't export the chat"), {
      description: error instanceof Error ? error.message : undefined
    })
  }
}

/** "Copy as Markdown": the same text as the export, on the clipboard. */
export async function copyResearchChatMarkdown(tab: Tab): Promise<void> {
  try {
    const markdown = await researchChatMarkdown(tab)
    if (markdown === null) {
      toast.error(translate('research.chatExport.unavailable', "This chat can't be exported."))
      return
    }
    await window.api.ui.writeClipboardText(markdown)
    toast.success(translate('research.chatExport.copied', 'Chat copied as Markdown'))
  } catch (error) {
    toast.error(translate('research.chatExport.copyFailed', "Couldn't copy the chat"), {
      description: error instanceof Error ? error.message : undefined
    })
  }
}
