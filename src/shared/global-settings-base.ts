import type { AsterSkillGlobalSettings } from './aster-skill-catalog'
import type { ClaudeAccountSwitchSettings } from './claude-account-switch-settings'
import type { ClaudeTokenSavingGlobalSettings } from './claude-token-saving'
import type { ExternalConversationSettings } from './external-conversation-settings'
import type { ModelWorkGlobalSettings } from './model-work-categories'
import type { NativeChatGlobalSettings } from './native-chat-appearance-settings'
import type { ResearchExperimentsShownGlobalSettings } from './research/research-experiments-shown'
import type { ResearchWatchWakeGlobalSettings } from './research/research-watch-wake-mode'
import type { ResearchWritingOutlineGlobalSettings } from './research/research-writing-outline-check'
import type { ServerAutoUpdateSettings } from './server-auto-update'
import type { WorktreeDeletionPreferences } from './worktree-deletion-preferences'

/** Settings groups owned by their feature modules and composed into GlobalSettings. */
export type GlobalSettingsBase = NativeChatGlobalSettings &
  WorktreeDeletionPreferences &
  ClaudeAccountSwitchSettings &
  ExternalConversationSettings &
  ServerAutoUpdateSettings &
  ClaudeTokenSavingGlobalSettings &
  ResearchWatchWakeGlobalSettings &
  ResearchWritingOutlineGlobalSettings &
  ResearchExperimentsShownGlobalSettings &
  ModelWorkGlobalSettings &
  AsterSkillGlobalSettings
