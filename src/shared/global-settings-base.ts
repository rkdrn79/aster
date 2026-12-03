import type { ClaudeAccountSwitchSettings } from './claude-account-switch-settings'
import type { ClaudeTokenSavingGlobalSettings } from './claude-token-saving'
import type { ExternalConversationSettings } from './external-conversation-settings'
import type { NativeChatGlobalSettings } from './native-chat-appearance-settings'
import type { ServerAutoUpdateSettings } from './server-auto-update'
import type { WorktreeDeletionPreferences } from './worktree-deletion-preferences'

/** Settings groups owned by their feature modules and composed into GlobalSettings. */
export type GlobalSettingsBase = NativeChatGlobalSettings &
  WorktreeDeletionPreferences &
  ClaudeAccountSwitchSettings &
  ExternalConversationSettings &
  ServerAutoUpdateSettings &
  ClaudeTokenSavingGlobalSettings
