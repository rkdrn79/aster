import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import type { SettingsSearchEntry } from './settings-search'
import { NATIVE_CHAT_RESUME_SETTING_SECTION_ID } from './native-chat-resume-setting-target'

export const getChatBehaviorTitle = (): string =>
  translate('components.settings.nativeChat.behaviorTitle', 'Behavior')

export const getChatBehaviorEntriesByKey = createLocalizedCatalog(() => ({
  resumeOnRestart: {
    targetSectionId: NATIVE_CHAT_RESUME_SETTING_SECTION_ID,
    title: translate(
      'auto.components.settings.ExperimentalPane.nativeChat.resumeTitle',
      'Resume working chats automatically after a restart'
    ),
    description: translate(
      'auto.components.settings.ExperimentalPane.nativeChat.resumeCopy',
      'When Aster quits or installs an update, chats that were working are automatically resumed when Aster is reopened.'
    ),
    keywords: [
      translate('components.settings.nativeChat.resumeSearchUpdate', 'update'),
      translate('components.settings.nativeChat.resumeSearchRelaunch', 'relaunch')
    ]
  },
  queueFollowUps: {
    targetSectionId: 'chat-queue-follow-ups',
    title: translate(
      'components.settings.nativeChat.queueWhileWorkingTitle',
      'Queue messages while the agent works'
    ),
    description: translate(
      'components.settings.nativeChat.queueWhileWorkingCopy',
      'Off: a message you send while the agent works goes into its current turn, when the agent can take it. On: it waits as a card until the turn ends. Alt+Enter (Option+Enter on a Mac) always queues, and a card’s Steer sends it now.'
    ),
    keywords: [
      translate('components.settings.nativeChat.queueSearchQueue', 'queue'),
      translate('components.settings.nativeChat.queueSearchSteer', 'steer')
    ]
  },
  shellEnvironment: {
    targetSectionId: 'chat-shell-environment',
    title: translate(
      'auto.components.settings.ExperimentalPane.nativeChat.shellEnvTitle',
      'Use your shell environment'
    ),
    description: translate(
      'auto.components.settings.ExperimentalPane.nativeChat.shellEnvCopy',
      'Codex and Claude chats start with every variable your login shell exports, the same as a terminal. Turn off to choose which ones they get.'
    ),
    keywords: [
      translate('components.settings.nativeChat.shellEnvSearchVariables', 'environment variables'),
      translate('components.settings.nativeChat.shellEnvSearchPath', 'PATH'),
      translate('components.settings.nativeChat.shellEnvSearchProxy', 'proxy')
    ]
  }
}))

export function getChatBehaviorSearchEntries(): SettingsSearchEntry[] {
  return [{ title: getChatBehaviorTitle() }, ...Object.values(getChatBehaviorEntriesByKey())]
}
