import { createContext, useMemo, type ContextType, type ReactNode } from 'react'
import type { NativeChatFileLinkContext } from './native-chat-file-link'
import {
  useNativeChatImageRuntimeContext,
  type NativeChatImageRuntimeContext
} from './native-chat-image-runtime-context'
import { useNativeChatFileLinkContext } from './use-native-chat-file-link-context'
import { runtimeTargetEnvironmentId } from '@/runtime/runtime-client-target'

export const NativeChatMarkdownImageOwnerContext = createContext<{
  fileLinkContext: NativeChatFileLinkContext | null
  runtimeContext: NativeChatImageRuntimeContext
  isVisible: boolean
  sessionId?: string | null
} | null>(null)

/** The chat's file-link context, retargeted at the runtime that owns the transcript's files. */
export function nativeChatMarkdownFileLinkContext(
  owner: ContextType<typeof NativeChatMarkdownImageOwnerContext>
): NativeChatFileLinkContext | null {
  const runtimeContext = owner?.runtimeContext ?? null
  return runtimeContext?.worktreePath && owner?.fileLinkContext
    ? {
        ...owner.fileLinkContext,
        worktreeId: runtimeContext.worktreeId ?? owner.fileLinkContext.worktreeId,
        worktreePath: runtimeContext.worktreePath,
        runtimeEnvironmentId: runtimeTargetEnvironmentId(runtimeContext.target)
      }
    : null
}

export function NativeChatMarkdownImageOwnerProvider({
  tabId,
  isVisible,
  sessionId,
  children
}: {
  tabId: string
  isVisible: boolean
  sessionId: string | null
  children: ReactNode
}): React.JSX.Element {
  const fileLinkContext = useNativeChatFileLinkContext(tabId)
  const runtimeContext = useNativeChatImageRuntimeContext(tabId)
  const value = useMemo(
    () => ({ fileLinkContext, runtimeContext, isVisible, sessionId }),
    [fileLinkContext, runtimeContext, isVisible, sessionId]
  )
  return (
    <NativeChatMarkdownImageOwnerContext.Provider value={value}>
      {children}
    </NativeChatMarkdownImageOwnerContext.Provider>
  )
}
