import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ExternalLink, FlaskConical } from 'lucide-react'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { useAppStore } from '@/store'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { keybindingMatchesAction } from '../../../../shared/keybindings'
import type { ResearchWindowPage } from '../../../../shared/research-page-window'
import { researchWindowPageLabel } from './research-window-page-labels'
import { useResearchRecords } from './research-records-store'
import {
  researchWindowPagesShown,
  useResearchExperimentsShown
} from './research-experiments-in-view'
import { selectResearchExperimentRecord } from './research-experiment-select'
import { openResearchView } from './research-navigation'
import { openResearchPanel } from './research-panel-dock-store'
import { ResearchWindowHubPaletteGroups } from './ResearchWindowHubPaletteGroups'

// Why the same carve-outs as the main window's ⌘K: terminals clear and code editors start chords
// on it, and the Figures canvas asks about its selection (and opens this palette when none is).
const PALETTE_KEY_OWNERS = '.xterm, .monaco-editor, [data-research-figure-canvas]'

type Props = {
  workspaceId: string
  hostId: string | null
  onShowSection: (page: ResearchWindowPage) => void
  /** Absent in a side: it already sits in the main window. */
  onOpenInMain?: () => void
  /** A project window: chats and panels of its hub instead of sections. */
  hub?: boolean
}

/**
 * A project window's ⌘K: the main window's jump palette lists every project, so here it lists
 * only this project: its chats, panels and Experiments (a side: its sections and Experiments),
 * plus a way to the main window.
 */
export function ResearchWindowPalette({
  workspaceId,
  hostId,
  onShowSection,
  onOpenInMain,
  hub = false
}: Props): React.JSX.Element {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // A page asks for the palette through the main window's modal; this window has no such modal.
  const requested = useAppStore((state) => state.activeModal === 'worktree-palette')
  useEffect(() => {
    if (requested) {
      setOpen(true)
      useAppStore.getState().closeModal()
    }
  }, [requested])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat || event.defaultPrevented || event.isComposing) {
        return
      }
      const { keybindings } = useAppStore.getState()
      if (
        !keybindingMatchesAction(
          'research.commandPalette',
          event,
          getShortcutPlatform(),
          keybindings
        )
      ) {
        return
      }
      const target = event.target instanceof Element ? event.target : null
      if (target?.closest(PALETTE_KEY_OWNERS)) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      setOpen((current) => !current)
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [])

  const document = useResearchRecords((state) => state.document)
  const showExperiments = useResearchExperimentsShown()
  const experiments = useMemo(
    () =>
      (document?.experiments ?? []).filter(
        (experiment) =>
          showExperiments &&
          !experiment.archived &&
          experiment.workspaceId === workspaceId &&
          (hostId === null || experiment.hostId === hostId)
      ),
    [document, hostId, showExperiments, workspaceId]
  )

  const run = (action: () => void | Promise<void>): void => {
    setOpen(false)
    void action()
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title={t('research.window.palette.title', 'Go to')}
      description={
        hub
          ? t(
              'research.window.palette.descriptionHub',
              'A chat, panel or Experiment of this project'
            )
          : t('research.window.palette.description', 'A section or Experiment of this project')
      }
    >
      <CommandInput
        placeholder={
          hub
            ? t('research.window.palette.placeholderHub', 'Go to a chat, panel or Experiment…')
            : t('research.window.palette.placeholder', 'Go to a section or Experiment…')
        }
      />
      <CommandList>
        <CommandEmpty>{t('research.window.palette.empty', 'Nothing matches')}</CommandEmpty>
        {hub ? (
          <ResearchWindowHubPaletteGroups workspaceId={workspaceId} hostId={hostId} run={run} />
        ) : (
          <CommandGroup heading={t('research.window.palette.sections', 'Sections')}>
            {researchWindowPagesShown(showExperiments).map((page) => (
              <CommandItem
                key={page}
                value={`section ${researchWindowPageLabel(page)}`}
                onSelect={() => run(() => onShowSection(page))}
              >
                {researchWindowPageLabel(page)}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {experiments.length > 0 ? (
          <CommandGroup heading={t('research.window.palette.experiments', 'Experiments')}>
            {experiments.map((experiment) => (
              <CommandItem
                key={experiment.id}
                value={`experiment ${experiment.name} ${experiment.id}`}
                onSelect={() =>
                  run(async () => {
                    if (hub) {
                      // Why its notebook: in the hub an Experiment opens as its own panel.
                      openResearchPanel({ kind: 'experiment', target: experiment.id })
                      openResearchView('research-hub')
                      return
                    }
                    await selectResearchExperimentRecord(experiment.id).catch(() => undefined)
                    onShowSection('research-experiments')
                  })
                }
              >
                <FlaskConical aria-hidden />
                {experiment.name}
              </CommandItem>
            ))}
          </CommandGroup>
        ) : null}
        {onOpenInMain ? (
          <CommandGroup heading={t('research.window.palette.window', 'Window')}>
            <CommandItem value="open in main window" onSelect={() => run(onOpenInMain)}>
              <ExternalLink aria-hidden />
              {t('research.window.openInMain', 'Open in main window')}
            </CommandItem>
          </CommandGroup>
        ) : null}
      </CommandList>
    </CommandDialog>
  )
}
