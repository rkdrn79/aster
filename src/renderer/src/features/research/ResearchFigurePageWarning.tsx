import { TriangleAlert } from 'lucide-react'
import { viewportBox, type CanvasViewport, type SceneBox } from './ResearchFigureCanvasOverlays'
import { translate } from '@/i18n/i18n'

/** An orange dashed page edge and a chip when something reaches past the print area. */
export function ResearchFigurePageWarning({
  page,
  count,
  viewport,
  onSelect
}: {
  page: SceneBox | null
  count: number
  viewport: CanvasViewport
  onSelect: () => void
}): React.JSX.Element | null {
  if (!page || count === 0) {
    return null
  }
  const box = viewportBox(page, viewport)
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute z-[5] rounded border-2 border-dashed border-status-warning"
        style={{ left: box.x - 1, top: box.y - 1, width: box.width + 2, height: box.height + 2 }}
      />
      <button
        type="button"
        className="absolute z-10 flex items-center gap-1 rounded-md border border-status-warning-border bg-background px-2 py-0.5 text-xs text-status-warning shadow-xs hover:bg-status-warning-background focus-visible:outline-2 focus-visible:outline-ring"
        style={{ left: Math.max(8, box.x), top: Math.max(8, box.y + box.height + 8) }}
        aria-label={translate(
          'research.figures.warning.selectAria',
          'Select the {{count}} elements outside the print area',
          { count, defaultValue_one: 'Select the {{count}} element outside the print area' }
        )}
        onClick={onSelect}
      >
        <TriangleAlert className="size-4" aria-hidden />
        {translate(
          'research.figures.warning.outside',
          '{{count}} elements outside the print area',
          {
            count,
            defaultValue_one: '{{count}} element outside the print area'
          }
        )}
      </button>
    </>
  )
}
