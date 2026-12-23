import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageSquareText } from 'lucide-react'
import { CommandGroup, CommandItem } from '@/components/ui/command'
import { researchChatDisplayTitle } from './research-chat-label'
import { useResearchExperimentsShown, researchPanelMenuKinds } from './research-experiments-in-view'
import { bindResearchHubChat } from './research-hub-chat'
import { useResearchHubStripView } from './research-hub-strip-source'
import { openResearchView } from './research-navigation'
import { openResearchPanel } from './research-panel-dock-store'
import { RESEARCH_PANEL_ICONS, researchPanelLabel } from './research-panel-kinds'

/**
 * A project window's ⌘K, past its Experiments: the project's open chats (its tabs) and the
 * panels + Panel offers, each shown in this window's hub. Mounted only while the palette is open.
 */
export function ResearchWindowHubPaletteGroups({
  workspaceId,
  hostId,
  run
}: {
  workspaceId: string
  hostId: string | null
  run: (action: () => void) => void
}): React.JSX.Element {
  const { t } = useTranslation()
  const showExperiments = useResearchExperimentsShown()
  const scope = useMemo(() => (hostId ? { hostId, workspaceId } : null), [hostId, workspaceId])
  const view = useResearchHubStripView(scope)
  const chats = useMemo(() => {
    const byId = new Map((view?.chats ?? []).map((tab) => [tab.entityId, tab]))
    return (view?.strip ?? []).flatMap((entry) => byId.get(entry) ?? [])
  }, [view])
  return (
    <>
      {scope && chats.length > 0 ? (
        <CommandGroup heading={t('research.window.palette.chats', 'Chats')}>
          {chats.map((tab) => {
            const title = researchChatDisplayTitle(tab)
            return (
              <CommandItem
                key={tab.entityId}
                value={`chat ${title} ${tab.entityId}`}
                onSelect={() =>
                  run(() => {
                    bindResearchHubChat(scope, tab.entityId)
                    openResearchView('research-hub')
                  })
                }
              >
                <MessageSquareText aria-hidden />
                {title}
              </CommandItem>
            )
          })}
        </CommandGroup>
      ) : null}
      <CommandGroup heading={t('research.window.palette.panels', 'Panels')}>
        {researchPanelMenuKinds(showExperiments).map((kind) => {
          const Icon = RESEARCH_PANEL_ICONS[kind]
          return (
            <CommandItem
              key={kind}
              value={`panel ${researchPanelLabel(kind)}`}
              onSelect={() =>
                run(() => {
                  openResearchPanel({ kind })
                  openResearchView('research-hub')
                })
              }
            >
              <Icon aria-hidden />
              {researchPanelLabel(kind)}
            </CommandItem>
          )
        })}
      </CommandGroup>
    </>
  )
}
