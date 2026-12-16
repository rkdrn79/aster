import { ChevronDown } from 'lucide-react'
import { ShortcutKeyCombo } from '@/components/ShortcutKeyCombo'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useShortcutKeyDetails } from '@/hooks/useShortcutLabel'
import { translate } from '@/i18n/i18n'
import { EXPERIMENT_PAGES, experimentPage, type ExperimentPage } from './research-experiment-page'
import { ResearchPanelExperimentItems } from './ResearchPanelExperimentPicker'

function experimentPageLabel(page: ExperimentPage): string {
  switch (page) {
    case 'notebook':
      return translate('research.experimentPage.pages.notebook', 'Notebook')
    case 'runs':
      return translate('research.experimentPage.pages.runs', 'Runs')
    case 'compare':
      return translate('research.experimentPage.pages.compare', 'Compare')
    case 'outputs':
      return translate('research.experimentPage.pages.outputs', 'Outputs')
  }
}

/** The Experiment's notebook and its Details as one segmented control in the header. */
export function ResearchExperimentPageTabs(): React.JSX.Element {
  const shortcut = useShortcutKeyDetails('research.toggleExperimentDetails')
  const list = (
    <TabsList
      aria-label={translate('research.experimentPage.pagesLabel', 'Experiment pages')}
      variant="box"
      className="h-auto max-w-full flex-wrap group-data-[orientation=horizontal]/tabs:h-auto"
    >
      {EXPERIMENT_PAGES.map((page) => (
        <TabsTrigger key={page} value={page} className="h-7 flex-auto">
          {experimentPageLabel(page)}
        </TabsTrigger>
      ))}
    </TabsList>
  )
  return (
    <Tooltip>
      <TooltipTrigger asChild>{list}</TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        <span className="flex items-center gap-2">
          {translate('research.experimentPage.switchTooltip', 'Switch notebook and details')}
          {shortcut.keys.length > 0 ? (
            <ShortcutKeyCombo
              keys={shortcut.keys}
              doubleTap={shortcut.doubleTap}
              className="gap-0.5"
              keyCapClassName="min-w-0 border-background/20 bg-background/10 px-1 py-0 text-3xs text-background shadow-none"
              separatorClassName="text-3xs text-background/70"
            />
          ) : null}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * In a hub panel the four pages sit behind one small button in the dock tab bar, instead of a
 * block of tabs above the content. In a column too narrow for the bar's other controls, the same
 * button also lists the project's Experiments (`switchExperiment`), so one control holds both.
 */
export function ResearchExperimentPageMenu({
  page,
  onPageChange,
  switchExperiment
}: {
  page: ExperimentPage
  onPageChange: (page: ExperimentPage) => void
  /** Also lists the Experiments the panel can show, marking this one. */
  switchExperiment?: { selectedId: string | null }
}): React.JSX.Element {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="bar"
          variant="ghost"
          aria-label={translate(
            'research.experimentPage.pageMenuLabel',
            'Experiment page: {{page}}',
            {
              page: experimentPageLabel(page)
            }
          )}
        >
          {experimentPageLabel(page)}
          <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={switchExperiment ? 'w-56' : 'w-40'}>
        <DropdownMenuRadioGroup
          value={page}
          onValueChange={(value) => {
            const next = experimentPage(value)
            if (next) {
              onPageChange(next)
            }
          }}
        >
          {EXPERIMENT_PAGES.map((entry) => (
            <DropdownMenuRadioItem key={entry} value={entry}>
              {experimentPageLabel(entry)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {switchExperiment ? (
          <ResearchPanelExperimentItems selectedId={switchExperiment.selectedId} separated />
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
