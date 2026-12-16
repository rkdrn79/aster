import { z } from 'zod'
import { useAppStore } from '@/store'
import type { Tab } from '../../../../shared/tab-types'
import { defaultAgentChatLabel } from '../../../../shared/agent-session-chat-label'

// What the person calls a chat, as their own app knows it: the tab's rename, else its title. The
// host records only the name it gave the chat on its own (the start of the first message), so
// anything that names a chat to the person asks here first. A chat whose tab was closed keeps the
// name it had at that moment for a while, so the card that waits for its results can still say it.

type NamedTab = Pick<Tab, 'customLabel' | 'aiVaultTitle' | 'label' | 'agentSessionAgent'>

/** The tab's own name, or null while it carries only its agent's placeholder ("Claude Chat"). */
export function researchChatTabName(tab: NamedTab): string | null {
  const named = tab.customLabel?.trim() || tab.aiVaultTitle?.title?.trim()
  if (named) {
    return named
  }
  const label = tab.label?.trim()
  if (!label || (tab.agentSessionAgent && label === defaultAgentChatLabel(tab.agentSessionAgent))) {
    return null
  }
  return label
}

const STORAGE_KEY = 'aster.research.closedChatNames'
/** Long enough to outlive the week a closed chat's results are kept. */
const KEEP_MS = 14 * 24 * 60 * 60_000
const KEEP_COUNT = 100

type Remembered = Record<string, { name: string; at: number }>

const rememberedEntry = z.object({ name: z.string().min(1), at: z.number() })

function readRemembered(): Remembered {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    const kept: Remembered = {}
    // Why entry by entry: one damaged name must not cost the rest.
    for (const [sessionId, entry] of Object.entries(
      z.record(z.string(), z.unknown()).parse(parsed)
    )) {
      const valid = rememberedEntry.safeParse(entry)
      if (valid.success) {
        kept[sessionId] = valid.data
      }
    }
    return kept
  } catch {
    return {}
  }
}

/** Keeps the name a chat had when its tab was closed. */
export function rememberClosedResearchChatName(
  sessionId: string,
  name: string,
  now = Date.now()
): void {
  const entries = Object.entries(readRemembered())
    .filter(([id, entry]) => id !== sessionId && now - entry.at < KEEP_MS)
    .toSorted((left, right) => right[1].at - left[1].at)
    .slice(0, KEEP_COUNT - 1)
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(Object.fromEntries([...entries, [sessionId, { name, at: now }]]))
    )
  } catch {
    // Why: a full storage only means the card names the chat as its host does.
  }
}

/** The name a closed chat had when it was closed, while it is still remembered. */
export function closedResearchChatName(sessionId: string, now = Date.now()): string | null {
  const entry = readRemembered()[sessionId]
  return entry && now - entry.at < KEEP_MS ? entry.name : null
}

/** Live: the person's name for a chat, following a rename while the card is on screen. */
export function useResearchChatPersonName(workspaceId: string, sessionId: string): string | null {
  const live = useAppStore((state) =>
    (state.unifiedTabsByWorktree[workspaceId] ?? []).find((tab) => tab.entityId === sessionId)
  )
  return live ? researchChatTabName(live) : closedResearchChatName(sessionId)
}
