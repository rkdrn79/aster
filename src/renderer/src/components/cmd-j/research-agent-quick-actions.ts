import { Activity, FolderTree, GitCompareArrows, Repeat, Send, SquareTerminal } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/store'
import { i18n, translate } from '@/i18n/i18n'
import {
  openResearchView,
  selectResearchInsideProject
} from '@/features/research/research-navigation'
import { openResearchPanel } from '@/features/research/research-panel-dock-store'
import type { ResearchPanelKind } from '@/features/research/research-panel-dock-layout'
import { createResearchShellTerminal } from '@/features/research/research-terminal-launch'
import {
  openResearchAgentDialog,
  type ResearchAgentDialog
} from '@/features/research/research-agent-dialogs'
import type { CmdJQuickAction } from './quick-actions'

/**
 * The Code layout's tab actions; in the Research layout their research versions below open in the
 * hub instead, so the palette never sends the person to the Code layout's tabs.
 */
export const CODE_LAYOUT_TAB_ACTION_IDS: ReadonlySet<string> = new Set([
  'new-terminal-tab',
  'new-browser-tab',
  'new-markdown-file'
])

function action(
  id: string,
  title: string,
  description: string,
  icon: LucideIcon,
  keywords: string[],
  go: () => void
): CmdJQuickAction {
  return {
    id: `research:${id}`,
    kind: 'action',
    title,
    description,
    icon,
    verbKeywords: keywords,
    isAvailable: () => ({ available: true }),
    run: async () => {
      go()
      return { status: 'ok' }
    }
  }
}

function openPanel(kind: ResearchPanelKind, target?: string): void {
  openResearchPanel(target ? { kind, target } : { kind })
  openResearchView('research-hub')
}

function openDialog(dialog: ResearchAgentDialog): void {
  openResearchView('research-hub')
  openResearchAgentDialog(dialog)
}

/** What the Code layout's header and tab bar offered, done beside the open project's chat. */
export function buildResearchAgentQuickActions(workspaceId: string): CmdJQuickAction[] {
  return [
    action(
      'new-terminal',
      translate('research.palette.newTerminal', 'New terminal'),
      translate('research.palette.newTerminalHint', 'A shell beside the chat'),
      SquareTerminal,
      ['new terminal', 'shell', 'terminal tab', 'workbench'],
      () => openPanel('terminal', createResearchShellTerminal(workspaceId) ?? undefined)
    ),
    action(
      'files',
      translate('research.panels.kind.files', 'Files'),
      translate('research.palette.filesHint', 'The project’s files beside the chat'),
      FolderTree,
      ['files', 'explorer', 'open file', 'editor'],
      () => openPanel('files')
    ),
    action(
      'changes',
      translate('research.panels.kind.changes', 'Changes'),
      translate('research.palette.changesHint', 'What changed, staging and commit'),
      GitCompareArrows,
      ['changes', 'source control', 'git', 'diff', 'commit', 'stage'],
      () => openPanel('changes')
    ),
    action(
      'delegate',
      translate('research.panels.terminal.delegate', 'Delegate a task'),
      translate(
        'research.workbench.delegateTooltip',
        'Send a task to an agent on another computer'
      ),
      Send,
      ['delegate', 'hand off', 'another computer'],
      () => openDialog('delegate')
    ),
    action(
      'background-tasks',
      translate('research.workbench.backgroundTasks', 'Background tasks'),
      translate('research.palette.backgroundTasksHint', 'Agents working in the background'),
      Activity,
      ['background', 'tasks', 'subagents', 'workers'],
      () => openDialog('background-tasks')
    ),
    action(
      'research-loop',
      translate('research.workbench.startLoop', 'Start research loop'),
      translate('research.palette.loopHint', 'An agent that runs hypotheses until it stops'),
      Repeat,
      ['loop', 'research loop', 'autonomous'],
      () => openDialog('loop')
    )
  ]
}

/** The project actions while the Research layout is on and a project is open; none otherwise. */
export function useResearchAgentQuickActions(): CmdJQuickAction[] {
  const enabled = useAppStore((state) => state.settings?.researchUiEnabled === true)
  const insideProject = useAppStore(selectResearchInsideProject)
  const workspaceId = useAppStore((state) => state.activeWorktreeId)
  useTranslation()
  const language = i18n.language
  return useMemo(() => {
    // Why: the rows' text is made here, so a language change has to rebuild them.
    void language
    return enabled && insideProject && workspaceId
      ? buildResearchAgentQuickActions(workspaceId)
      : []
  }, [enabled, insideProject, language, workspaceId])
}
