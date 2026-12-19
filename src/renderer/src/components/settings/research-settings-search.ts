import { FlaskConical } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import type { SettingsNavSection } from '@/lib/settings-navigation-types'
import { getResearchUiSearchEntry } from '@/features/research/ResearchUiSetting'
import type { SettingsSearchEntry } from './settings-search'
import { RESEARCH_SETTINGS_SECTION_ID } from './settings-research-layout'

export const getResearchDefaultAgentSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate('research.settings.defaultAgentTitle', 'Default research agent'),
    description: translate(
      'research.settings.defaultAgentDescription',
      'Starts experiment chats, reviews and paper reading, and new agent tabs.'
    ),
    keywords: ['agent', 'default', 'claude', 'codex', 'research', 'chat'],
    targetSectionId: 'research-default-agent'
  })
)

export const getModelByWorkSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('research.modelByWork.title', 'Model by work'),
  description: translate(
    'research.modelByWork.description',
    'Choose the model for each kind of work Aster starts on its own, such as the art director, reviewers and background agents. Chats you start keep the model you pick. If a provider refuses a model, Aster moves to the next one in the chain.'
  ),
  keywords: [
    'model',
    'chain',
    'fallback',
    'review',
    'writing',
    'figures',
    'rebuttal',
    'claude',
    'codex',
    'effort',
    'subagent'
  ],
  targetSectionId: 'research-model-by-work'
}))

export const getModelByWorkSubagentSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate('research.modelByWork.subagentTitle', 'Claude Code subagents follow Analysis'),
    description: translate(
      'research.modelByWork.subagentDescription',
      'Claude Code starts its own subagents on a cheaper model. When this is on, they start on the first Claude model of the Analysis row instead: better answers from subagents, at a higher cost for each question. New chats only. Off by default; while it is off, the Token saving subagent model applies.'
    ),
    keywords: ['subagent', 'claude code', 'token', 'cost', 'analysis', 'model'],
    targetSectionId: 'research-model-by-work-subagents'
  })
)

export const getResearchDeadlineZoneSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate('research.settings.deadlineZoneTitle', 'Deadline time zone'),
    description: translate(
      'research.settings.deadlineZoneDescription',
      'Time zone for conference deadlines and countdowns.'
    ),
    keywords: ['deadline', 'conference', 'time zone', 'timezone', 'aoe', 'countdown'],
    targetSectionId: 'research-deadline-zone'
  })
)

export const getResearchReadingLanguageSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate('research.settings.readingLanguageTitle', 'Reading language'),
    description: translate(
      'research.settings.readingLanguageDescription',
      'Language the Library reading agent explains and translates papers in.'
    ),
    keywords: ['library', 'paper', 'reading', 'language', 'translate', 'explain'],
    targetSectionId: 'research-reading-language'
  })
)

export const getResearchChatPapersSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('research.settings.chatPapersTitle', 'Papers mentioned in chat'),
  description: translate(
    'research.settings.chatPapersDescription',
    "When a chat names a paper the project's Library lacks: ask, add it with its PDF, or do nothing."
  ),
  keywords: ['library', 'paper', 'chat', 'arxiv', 'doi', 'citation', 'automatic', 'add'],
  targetSectionId: 'research-chat-papers'
}))

export const getResearchWatchWakeSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('research.settings.watchWakeTitle', 'When jobs end'),
  description: translate(
    'research.settings.watchWakeDescription',
    'What Aster does when a job or Run an agent is watching ends: wake its chat, or only tell you.'
  ),
  keywords: [
    'job',
    'jobs',
    'run',
    'watch',
    'wake',
    'notify',
    'notification',
    'batch',
    'finish',
    'end',
    'slurm',
    'agent',
    'token'
  ],
  targetSectionId: 'research-watch-wake'
}))

export const getResearchWritingOutlineSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate(
      'research.settings.outlineCheckTitle',
      'Check the outline with me before drafting'
    ),
    description: translate(
      'research.settings.outlineCheckDescription',
      'Off: the Writing agent drafts right away. On: before it drafts the introduction, abstract, method, experiments or related work, it shows its five-line outline in the chat and waits for your yes. You can ask for this in any chat too, for one section: say "check with me first".'
    ),
    keywords: [
      'writing',
      'outline',
      'skeleton',
      'confirm',
      'check',
      'draft',
      'ask',
      'intro',
      'abstract',
      '뼈대',
      '스켈레톤',
      '확인'
    ],
    targetSectionId: 'research-writing-outline'
  })
)

export const getResearchExperimentsShownSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate('research.settings.experimentsShownTitle', 'Show Experiments'),
    description: translate(
      'research.settings.experimentsShownDescription',
      'On: the sidebar, the + Panel menu and ⌘K offer Experiments, and Aster keeps their Runs current while you look at them. Off: Experiments are hidden and Aster reads no Runs for them. Agents can still record and launch Runs either way.'
    ),
    keywords: ['experiments', 'experiment', 'runs', 'run', 'sidebar', 'hide', 'show', '숨기기'],
    targetSectionId: 'research-experiments-shown'
  })
)

export const getResearchComputeSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('research.settings.computeTitle', 'Compute hosts'),
  description: translate(
    'research.settings.computeDescription',
    'SSH hosts and GPU servers that run experiments.'
  ),
  keywords: ['compute', 'gpu', 'ssh', 'server', 'cluster', 'slurm', 'host'],
  targetSectionId: 'research-compute'
}))

export const getResearchMirrorsSearchEntry = createLocalizedCatalog((): SettingsSearchEntry => ({
  title: translate('research.mirrors.title', 'Registered mirrors'),
  description: translate(
    'research.mirrors.description',
    'Servers that accept Runs from one of your projects through your own relay, also while this computer is off.'
  ),
  keywords: ['mirror', 'relay', 'server', 'run', 'remote', 'revoke', 'gpu', 'phone'],
  targetSectionId: 'research-mirrors'
}))

export const getResearchFigureAgentSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate('research.settings.figureAgentTitle', 'Figure agent'),
    description: translate(
      'research.settings.figureAgentDescription',
      "What a new project's Figure agent starts with; each project changes it in the Figures agent panel."
    ),
    keywords: [
      'figure',
      'careful',
      'art director',
      'critic',
      'reference',
      'concept',
      'codex',
      'image'
    ],
    targetSectionId: 'research-figure-agent'
  })
)

export const getResearchFigureReferencesSearchEntry = createLocalizedCatalog(
  (): SettingsSearchEntry => ({
    title: translate('research.settings.figureReferencesTitle', 'Figure references'),
    description: translate(
      'research.settings.figureReferencesDescription',
      'Published figures the Figure agent follows, kept on this computer; Aster never bundles them.'
    ),
    keywords: ['figure', 'reference', 'folder', 'image', 'library', 'refs'],
    targetSectionId: 'research-figure-references'
  })
)

export function getResearchSettingsSearchEntries(): SettingsSearchEntry[] {
  return [
    getResearchUiSearchEntry(),
    getResearchExperimentsShownSearchEntry(),
    getResearchDefaultAgentSearchEntry(),
    getModelByWorkSearchEntry(),
    getModelByWorkSubagentSearchEntry(),
    getResearchDeadlineZoneSearchEntry(),
    getResearchReadingLanguageSearchEntry(),
    getResearchChatPapersSearchEntry(),
    getResearchFigureAgentSearchEntry(),
    getResearchFigureReferencesSearchEntry(),
    getResearchWatchWakeSearchEntry(),
    getResearchComputeSearchEntry(),
    getResearchMirrorsSearchEntry()
  ]
}

export function getResearchSettingsSection(): SettingsNavSection {
  return {
    id: RESEARCH_SETTINGS_SECTION_ID,
    title: translate('research.settings.title', 'Research'),
    description: translate(
      'research.settings.description',
      'Layout, research agent, deadlines, Library and compute.'
    ),
    icon: FlaskConical,
    searchEntries: getResearchSettingsSearchEntries(),
    group: 'research'
  }
}
