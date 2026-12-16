import { Maximize, Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'

function ZoomButton({
  label,
  keys,
  onClick,
  children
}: {
  label: string
  keys: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={label}
          aria-keyshortcuts={keys}
          onClick={onClick}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
        <span className="ml-2 font-mono text-background/70">{keys}</span>
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * The graph's zoom, small in the corner of its canvas: out, the level (a click returns to 100%),
 * in, and fit. It is the only thing that overlays the graph.
 */
export function ResearchGraphZoomControl({
  zoom,
  onZoomIn,
  onZoomOut,
  onFit,
  onReset
}: {
  zoom: number
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  onReset: () => void
}): React.JSX.Element {
  return (
    <div
      role="group"
      aria-label={translate('research.graph.zoom', 'Zoom')}
      data-research-graph-zoom=""
      className="absolute right-3 bottom-3 z-10 flex items-center gap-0.5 rounded-lg bg-card p-0.5 text-card-foreground shadow-raised ring-1 ring-foreground/8 dark:ring-foreground/10"
    >
      <ZoomButton
        label={translate('research.graph.zoomOut', 'Zoom out')}
        keys="-"
        onClick={onZoomOut}
      >
        <Minus aria-hidden />
      </ZoomButton>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="xs"
            variant="ghost"
            aria-label={translate('research.graph.zoomReset', 'Zoom {{percent}}%. Reset to 100%', {
              percent: Math.round(zoom * 100)
            })}
            onClick={onReset}
          >
            <span className="inline-block min-w-8 tabular-nums">{Math.round(zoom * 100)}%</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top" sideOffset={4}>
          {translate('research.graph.zoomResetTip', 'Actual size')}
          <span className="ml-2 font-mono text-background/70">1</span>
        </TooltipContent>
      </Tooltip>
      <ZoomButton label={translate('research.graph.zoomIn', 'Zoom in')} keys="+" onClick={onZoomIn}>
        <Plus aria-hidden />
      </ZoomButton>
      <ZoomButton label={translate('research.graph.fit', 'Fit to view')} keys="0" onClick={onFit}>
        <Maximize aria-hidden />
      </ZoomButton>
    </div>
  )
}
