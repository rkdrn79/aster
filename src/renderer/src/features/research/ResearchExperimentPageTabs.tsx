import { ShortcutKeyCombo } from '@/components/ShortcutKeyCombo'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useShortcutKeyDetails } from '@/hooks/useShortcutLabel'
import { EXPERIMENT_PAGE_LABELS, EXPERIMENT_PAGES } from './research-experiment-page'

/** The Experiment's notebook and its Details as one segmented control in the header. */
export function ResearchExperimentPageTabs({
  compact = false
}: {
  /** In a hub panel: the four pages sit in two rows until the column is wide enough for one. */
  compact?: boolean
}): React.JSX.Element {
  const shortcut = useShortcutKeyDetails('research.toggleExperimentDetails')
  const list = (
    <TabsList
      aria-label="Experiment pages"
      variant="box"
      // Why two rows when narrow: in a hub panel the four pages stay readable instead of clipping.
      className={cn(
        'h-auto max-w-full group-data-[orientation=horizontal]/tabs:h-auto',
        compact ? 'grid w-full grid-cols-2 @min-[16rem]:flex @min-[16rem]:w-fit' : 'flex-wrap'
      )}
    >
      {EXPERIMENT_PAGES.map((page) => (
        <TabsTrigger key={page} value={page} className="h-7 flex-auto">
          {EXPERIMENT_PAGE_LABELS[page]}
        </TabsTrigger>
      ))}
    </TabsList>
  )
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {compact ? <div className="@container w-full">{list}</div> : list}
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        <span className="flex items-center gap-2">
          Switch notebook and details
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
