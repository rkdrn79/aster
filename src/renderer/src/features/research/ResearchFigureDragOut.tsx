import { hashElementsVersion } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { FileImage } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { usePreparedDrag } from './research-drag-out'
import {
  CANVAS_DRAG_DPI,
  canvasDragChoice,
  type CanvasDragChoice
} from './research-figure-canvas-drag'
import { useFigureEditorHandle } from './research-figure-editor-handle'
import { figurePngBlob, figureSvg } from './research-figure-export-formats'

const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform)

async function canvasDragBytes(
  api: ExcalidrawImperativeAPI,
  choice: CanvasDragChoice
): Promise<Uint8Array> {
  const options = { transparent: false, selectionOnly: choice.selectionOnly }
  if (choice.format === 'png') {
    const blob = await figurePngBlob(api, CANVAS_DRAG_DPI, options)
    return new Uint8Array(await blob.arrayBuffer())
  }
  const svg = await figureSvg(api, options)
  return new TextEncoder().encode(svg.outerHTML)
}

/**
 * The open figure as a file to drag out of the toolbar into Finder, Slack or Keynote: the
 * selection when there is one, else the whole page, drawn from the canvas as it is now (unsaved
 * edits included). PNG; Option-drag for SVG. Excalidraw owns the canvas's own pointer, so this
 * small handle beside Export is where the drag starts.
 */
export function ResearchFigureDragOut({
  selectionCount
}: {
  selectionCount: number
}): React.JSX.Element | null {
  const drag = usePreparedDrag(({ altKey }) => {
    const handle = useFigureEditorHandle.getState().handle
    const prepareBytes = window.api.mediaPreview?.prepareDragBytes
    if (!handle || !prepareBytes) {
      return null
    }
    const { api, target } = handle
    const selected = api.getAppState().selectedElementIds
    const choice = canvasDragChoice({
      slug: target.slug,
      selectedIds: Object.keys(selected).filter((id) => selected[id]),
      altKey,
      sceneVersion: hashElementsVersion(api.getSceneElementsIncludingDeleted())
    })
    return {
      key: `${target.folder}/${choice.key}`,
      prepare: async () => {
        const bytes = await canvasDragBytes(api, choice)
        return (await prepareBytes({ bytes, suggestedName: choice.fileName })).token
      }
    }
  })
  if (!drag.draggable) {
    return null
  }
  const key = isMac ? '⌥' : 'Alt'
  const hint =
    selectionCount > 0
      ? translate(
          'research.figures.dragOut.selection',
          'Drag the selection to Finder or another app (PNG; hold {{key}} for SVG)',
          { key }
        )
      : translate(
          'research.figures.dragOut.figure',
          'Drag the figure to Finder or another app (PNG; hold {{key}} for SVG)',
          { key }
        )
  return (
    <span
      role="img"
      aria-label={hint}
      title={hint}
      data-figure-drag-out={selectionCount > 0 ? 'selection' : 'figure'}
      draggable
      className={cn(
        buttonVariants({ variant: 'quiet', size: 'icon-bar' }),
        'cursor-grab active:cursor-grabbing'
      )}
      onPointerEnter={drag.onPointerEnter}
      // Why again on press: Option may be held only now, and the SVG needs getting ready too.
      onPointerDown={drag.onPointerEnter}
      onDragStart={drag.onDragStart}
    >
      <FileImage aria-hidden />
    </span>
  )
}
