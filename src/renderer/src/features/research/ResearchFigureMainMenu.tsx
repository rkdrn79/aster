import { CaptureUpdateAction, MainMenu, newElementWith } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import {
  Download,
  Eraser,
  Grid3x3,
  History,
  LifeBuoy,
  Magnet,
  LockOpen,
  Maximize,
  Palette,
  RectangleHorizontal,
  ScanSearch
} from 'lucide-react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { PAGE_FRAME_ID } from '../../../../research-harness/research-figures-model.mjs'
import { figureCommand } from './research-figure-commands'
import { fitFigureInView } from './research-figure-editor-config'
import { unlockElements } from './research-figure-lock'

const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform)
const mod = isMac ? '⌘' : 'Ctrl+'

/** Deletes everything but the page frame, in one undo step. */
function clearDrawing(api: ExcalidrawImperativeAPI): void {
  const elements = api.getSceneElementsIncludingDeleted()
  const page = elements.find((element) => element.id === PAGE_FRAME_ID)
  api.updateScene({
    elements: elements.map((element) =>
      element.id === page?.id || element.isDeleted
        ? element
        : newElementWith(element, { isDeleted: true })
    ),
    captureUpdate: CaptureUpdateAction.IMMEDIATELY
  })
  toast.success(
    translate(
      'research.figures.menu.cleared',
      'Drawing cleared; the page stays. {{keys}}Z brings it back.',
      {
        keys: mod
      }
    )
  )
}

/** Fits after the menu has closed, which hands the focus back to the canvas a beat later. */
function fitIn(api: () => ExcalidrawImperativeAPI | null, only: 'page' | 'selection'): void {
  window.requestAnimationFrame(() => {
    const current = api()
    if (!current) {
      return
    }
    if (
      only === 'selection' &&
      !Object.values(current.getAppState().selectedElementIds).some(Boolean)
    ) {
      toast(translate('research.figures.menu.selectFirst', 'Select something to zoom to it.'))
      return
    }
    fitFigureInView(current, only)
  })
}

/**
 * The figure's own menu in place of Excalidraw's (no reset, no social links): page and style,
 * grid and snapping, export, history, help, and clearing the drawing but not the page.
 */
export function ResearchFigureMainMenu({
  api,
  grid,
  snap
}: {
  api: () => ExcalidrawImperativeAPI | null
  grid: boolean
  snap: boolean
}): React.JSX.Element {
  const setGrid = (value: boolean): void => {
    api()?.updateScene({
      appState: { gridModeEnabled: value },
      captureUpdate: CaptureUpdateAction.NEVER
    })
  }
  const setSnap = (value: boolean): void => {
    api()?.updateScene({
      appState: { objectsSnapModeEnabled: value },
      captureUpdate: CaptureUpdateAction.NEVER
    })
  }
  return (
    <MainMenu>
      <MainMenu.Item icon={<RectangleHorizontal />} onSelect={() => figureCommand('page-size')}>
        {translate('research.figures.menu.pageSize', 'Page size…')}
      </MainMenu.Item>
      <MainMenu.Item icon={<Palette />} onSelect={() => figureCommand('style')}>
        {translate('research.figures.menu.paperColors', 'Paper colors…')}
      </MainMenu.Item>
      <MainMenu.Separator />
      <MainMenu.Item
        icon={<Grid3x3 />}
        selected={grid}
        shortcut={`${mod}'`}
        onSelect={() => setGrid(!grid)}
      >
        {translate('research.figures.menu.grid', 'Grid')}
      </MainMenu.Item>
      <MainMenu.Item
        icon={<Magnet />}
        selected={snap}
        shortcut="Alt+S"
        onSelect={() => setSnap(!snap)}
      >
        {translate('research.figures.menu.snap', 'Snap to objects')}
      </MainMenu.Item>
      <MainMenu.Separator />
      <MainMenu.Item icon={<Maximize />} shortcut="Shift+1" onSelect={() => fitIn(api, 'page')}>
        {translate('research.figures.menu.fitPage', 'Fit the page in view')}
      </MainMenu.Item>
      <MainMenu.Item
        icon={<ScanSearch />}
        shortcut="Shift+2"
        onSelect={() => fitIn(api, 'selection')}
      >
        {translate('research.figures.menu.fitSelection', 'Zoom to the selection')}
      </MainMenu.Item>
      <MainMenu.Separator />
      <MainMenu.Item
        icon={<LockOpen />}
        onSelect={() => {
          const current = api()
          const count = current ? unlockElements(current) : 0
          if (!count) {
            toast(
              translate('research.figures.menu.nothingLocked', 'Nothing on the figure is locked.')
            )
          }
        }}
      >
        {translate('research.figures.menu.unlockAll', 'Unlock all')}
      </MainMenu.Item>
      <MainMenu.Separator />
      <MainMenu.Item icon={<Download />} onSelect={() => figureCommand('export')}>
        {translate('research.figures.menu.export', 'Export…')}
      </MainMenu.Item>
      <MainMenu.Item icon={<History />} onSelect={() => figureCommand('history')}>
        {translate('research.figures.menu.history', 'History')}
      </MainMenu.Item>
      <MainMenu.Item
        icon={<LifeBuoy />}
        shortcut="?"
        onSelect={() =>
          api()?.updateScene({
            appState: { openDialog: { name: 'help' } },
            captureUpdate: CaptureUpdateAction.NEVER
          })
        }
      >
        {translate('research.figures.menu.help', 'Help and shortcuts')}
      </MainMenu.Item>
      <MainMenu.Separator />
      <MainMenu.Item
        icon={<Eraser />}
        onSelect={() => {
          const current = api()
          if (current) {
            clearDrawing(current)
          }
        }}
      >
        {translate('research.figures.menu.clear', 'Clear drawing (keeps the page)')}
      </MainMenu.Item>
    </MainMenu>
  )
}
