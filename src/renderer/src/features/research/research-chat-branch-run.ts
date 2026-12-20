// Making a branch: the chat's host copies its conversation up to the chosen message, a new chat
// takes the copy over, and the research document remembers which chat it came from. The chat the
// branch came from is never changed.

import { useSyncExternalStore } from 'react'
import type { AgentJournalMessageItem } from '../../../../shared/agent-session-journal-types'
import type { AgentType } from '../../../../shared/agent-status-types'
import { splitAsterContext } from '../../../../shared/aster-context-block'
import { normalizeExecutionHostId } from '../../../../shared/execution-host'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import { isTuiAgent } from '../../../../shared/tui-agent-config'
import { useAppStore } from '@/store'
import { activateAndRevealWorkspace } from '@/lib/worktree-activation'
import { translate } from '@/i18n/i18n'
import {
  prepareStructuredAgentSessionBranch,
  structuredAgentSessionBranchSupport
} from '@/runtime/structured-agent-session-branch-client'
import { structuredAgentSessionDraftScopeKey } from '@/components/native-chat/native-chat-composer-draft-store'
import { returnMessageToComposer } from '@/components/native-chat/structured-agent-session-message-hand-back'
import { useResearchRecords } from './research-records-store'
import {
  researchChatBranchName,
  researchChatFamilyCopies,
  researchSubtaskName,
  withResearchChatBranch,
  type ResearchChatScope
} from './research-chat-branches'
import {
  researchChatBranchHostUpdateText,
  researchChatBranchLaunchFailedText,
  researchChatBranchOfflineText,
  researchChatBranchReasonCopy
} from './research-chat-branch-copy'
import { launchResearchChat } from './research-chat-launch'
import { openChatInResearchWindow, researchWindowSurfaceTarget } from './research-window-surface'
import { showResearchTabInHub } from './research-hub-chat-open'

export type ResearchChatBranchSource = ResearchChatScope & {
  sessionId: string
  agent: AgentType
  /** The chat's name as it shows now; the branch is named after it. */
  label: string
  target: RuntimeClientTarget
}

/**
 * Where the branch is made. `through`: the branch keeps everything before `beforeItemId` (all of
 * the chat when null), so it ends at the agent's reply. `message`: it keeps everything before the
 * person's message `beforeItemId`, which `edit` puts back in its composer or `resend` asks again.
 */
export type ResearchChatBranchRequest =
  | { at: 'through'; beforeItemId: string | null }
  | {
      at: 'message'
      beforeItemId: string
      edit?: { itemId: string; blocks: AgentJournalMessageItem['blocks'] }
      resend?: string
    }

/** What the copy is for: `branch` opens in place of this chat, `fork` keeps working in the
 *  background (on `prompt`, when given), `subtask` works on `task` and reports back here. `name`
 *  replaces the name Aster would give a branch or fork. */
export type ResearchChatCopyRequest =
  | { kind: 'branch'; name?: string }
  | { kind: 'fork'; name?: string; prompt?: string }
  | { kind: 'subtask'; task: string }

export type ResearchChatBranchOutcome = { sessionId: string; name: string } | { error: string }

/** What a subtask's copy is asked: the task, and to end with what the chat it came from needs. */
export function researchSubtaskPrompt(task: string): string {
  return [
    `Subtask: ${task.trim()}`,
    '',
    'Work on this side task on your own, using the conversation above as context. When you are done, end with a short, self-contained summary of the result: it goes back to the main conversation.'
  ].join('\n')
}

const pending = new Set<string>()
const listeners = new Set<() => void>()
const changed = (): void => listeners.forEach((listener) => listener())
const pendingKey = (source: ResearchChatScope & { sessionId: string }): string =>
  JSON.stringify([source.hostId, source.workspaceId, source.sessionId])

/** Whether a branch of this chat is being made right now. */
export function useResearchChatBranchPending(
  source: (ResearchChatScope & { sessionId: string }) | null
): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (source ? pending.has(pendingKey(source)) : false),
    () => false
  )
}

/** The message's own words: Aster's machine context is added again when the branch sends it. */
function editableBlocks(
  blocks: AgentJournalMessageItem['blocks']
): AgentJournalMessageItem['blocks'] {
  return blocks.map((block) =>
    block.type === 'text'
      ? { ...block, text: splitAsterContext(block.text)?.request ?? block.text }
      : block
  )
}

export async function branchResearchChat(
  source: ResearchChatBranchSource,
  request: ResearchChatBranchRequest,
  copy: ResearchChatCopyRequest = { kind: 'branch' }
): Promise<ResearchChatBranchOutcome> {
  const key = pendingKey(source)
  if (pending.has(key)) {
    return {
      error: translate(
        'research.chatBranches.alreadyCopying',
        'A copy of this chat is already being made.'
      )
    }
  }
  if (!isTuiAgent(source.agent)) {
    return { error: researchChatBranchReasonCopy('unsupported', source.agent) }
  }
  const agent = source.agent
  pending.add(key)
  changed()
  try {
    const support = await structuredAgentSessionBranchSupport(source.target)
    if (support !== 'supported') {
      return {
        error:
          support === 'unreachable'
            ? researchChatBranchOfflineText()
            : researchChatBranchHostUpdateText()
      }
    }
    const prepared = await prepareStructuredAgentSessionBranch(source.target, {
      sessionId: source.sessionId,
      beforeItemId: request.beforeItemId
    })
    if (!prepared.ok) {
      return {
        error: researchChatBranchReasonCopy(prepared.reason, agent, prepared.providerVersion)
      }
    }
    await useResearchRecords.getState().load()
    const document = useResearchRecords.getState().document
    const name =
      copy.kind === 'subtask'
        ? researchSubtaskName(copy.task)
        : copy.name?.trim() ||
          researchChatBranchName(
            source.label,
            copy.kind,
            researchChatFamilyCopies(document, source, source.sessionId, copy.kind)
          )
    const prompt =
      copy.kind === 'subtask'
        ? researchSubtaskPrompt(copy.task)
        : copy.kind === 'fork' && copy.prompt?.trim()
          ? copy.prompt.trim()
          : request.at === 'message'
            ? request.resend
            : undefined
    const launched = await launchResearchChat({
      hostId: source.hostId,
      workspaceId: source.workspaceId,
      agent,
      label: name,
      activate: false,
      ...(prepared.providerSessionId
        ? { resumeFrom: { providerSessionId: prepared.providerSessionId } }
        : {}),
      ...(prompt ? { prompt } : {})
    })
    if ('error' in launched) {
      console.warn(
        '[research-branch] the copy was made but its chat did not start:',
        launched.error
      )
      return { error: researchChatBranchLaunchFailedText() }
    }
    if (request.at === 'message' && request.edit) {
      returnMessageToComposer(
        structuredAgentSessionDraftScopeKey(launched.sessionId),
        `branched-${request.edit.itemId}`,
        editableBlocks(request.edit.blocks)
      )
    }
    await useResearchRecords.getState().update((document) =>
      withResearchChatBranch(document, source, launched.sessionId, {
        parentSessionId: source.sessionId,
        // `through` names the last message it keeps; `message`, the person's message it starts at.
        messageNumber: prepared.keptMessages + (request.at === 'message' ? 1 : 0),
        createdAt: new Date().toISOString(),
        ...(copy.kind === 'branch' ? {} : { kind: copy.kind }),
        ...(copy.kind === 'subtask' ? { task: copy.task.trim().slice(0, 4000) } : {})
      })
    )
    return { sessionId: launched.sessionId, name }
  } catch (cause) {
    return {
      error: translate(
        'research.chatBranches.copyFailed',
        'This chat could not be copied. {{reason}}',
        { reason: cause instanceof Error ? cause.message : String(cause) }
      )
    }
  } finally {
    pending.delete(key)
    changed()
  }
}

/** Opens a chat of this workspace where chats open here: a project window's Chats, else the
 *  project's hub (the Code layout when Research is off). False when its tab is not here (yet). */
export function openResearchChatHere(scope: ResearchChatScope, sessionId: string): boolean {
  const state = useAppStore.getState()
  const tab = (state.unifiedTabsByWorktree[scope.workspaceId] ?? []).find(
    (candidate) => candidate.entityId === sessionId
  )
  if (!tab) {
    return false
  }
  if (researchWindowSurfaceTarget()) {
    return openChatInResearchWindow(scope.workspaceId, tab.id)
  }
  if (showResearchTabInHub(scope.workspaceId, sessionId, scope.hostId)) {
    return true
  }
  const executionHostId = tab.executionHostId ?? normalizeExecutionHostId(scope.hostId)
  if (
    activateAndRevealWorkspace(
      scope.workspaceId,
      executionHostId ? { executionHostId } : undefined
    ) === false
  ) {
    return false
  }
  state.activateTab(tab.id, { worktreeId: scope.workspaceId })
  return true
}
