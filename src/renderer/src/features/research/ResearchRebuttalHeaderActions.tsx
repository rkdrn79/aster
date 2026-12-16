import { PanelRight } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { Button } from '@/components/ui/button'
import { ResearchToolbarIconButton } from './ResearchPanelToolbar'
import { ResearchRebuttalLanguageMenu } from './ResearchRebuttalLanguageMenu'
import { ResearchRebuttalPageMenu } from './ResearchRebuttalPageMenu'
import { ResearchRebuttalReviewsMenu } from './ResearchRebuttalReviewsMenu'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import type { RebuttalPageTranslations } from './use-rebuttal-page-translations'
import type { RebuttalActions } from './use-research-rebuttal-actions'

/** The Rebuttal header's right side: reading language, reviews, the side panel and settings. */
export function ResearchRebuttalHeaderActions({
  snapshot,
  readOnly,
  translations,
  actions,
  panelOpen,
  onPanelOpenChange,
  onImportAgain,
  onAddReviewer,
  onError,
  compact = false
}: {
  snapshot: RebuttalSnapshot
  readOnly: boolean
  translations: RebuttalPageTranslations
  actions: Pick<RebuttalActions, 'setAgentEdits'>
  panelOpen: boolean
  onPanelOpenChange: (open: boolean) => void
  onImportAgain: () => void
  onAddReviewer: () => void
  onError: (message: string | null) => void
  /** In a hub panel's tab bar: icons with tooltips instead of labelled buttons. */
  compact?: boolean
}): React.JSX.Element {
  return (
    <>
      <ResearchRebuttalLanguageMenu
        language={translations.language}
        onLanguageChange={translations.setLanguage}
        view={translations.view}
        onViewChange={translations.setView}
        todo={translations.todo.length}
        agentBusy={translations.agentBusy}
        readOnly={readOnly}
        onTranslate={() => void translations.ask(translations.todo.length).then(onError)}
        compact={compact}
      />
      <ResearchRebuttalReviewsMenu
        snapshot={snapshot}
        onImportAgain={onImportAgain}
        onAddReviewer={onAddReviewer}
        compact={compact}
      />
      {compact ? (
        <ResearchToolbarIconButton
          icon={PanelRight}
          label={
            panelOpen
              ? translate('research.rebuttal.sidePanelHide', 'Hide side panel')
              : translate('research.rebuttal.sidePanelShow', 'Show side panel')
          }
          pressed={panelOpen}
          onClick={() => onPanelOpenChange(!panelOpen)}
        />
      ) : (
        <Button
          size="xs"
          variant={panelOpen ? 'secondary' : 'ghost'}
          aria-pressed={panelOpen}
          onClick={() => onPanelOpenChange(!panelOpen)}
        >
          <PanelRight aria-hidden /> {translate('research.rebuttal.panelButton', 'Panel')}
        </Button>
      )}
      <ResearchRebuttalPageMenu
        compact={compact}
        agentEdits={snapshot.bundle.meta.agentEdits}
        readOnly={readOnly}
        onAgentEditsChange={(mode) => void actions.setAgentEdits(mode).then(onError)}
        snapshot={snapshot}
      />
    </>
  )
}
