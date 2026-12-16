import { PAGE_FRAME_ID } from '../../../../research-harness/research-figures-model.mjs'
import type { FigureQuickRequest } from './research-figures-agent-prompts'
import { translate } from '@/i18n/i18n'

/** What is on the canvas, as far as the agent's quick actions care; `plot` when a plot is open. */
export type FigureCanvasState = 'none' | 'empty' | 'sketch' | 'drawn' | 'plot'

export type FigureQuickActionId = FigureQuickRequest | 'recreate'

export type FigureQuickAction = {
  id: FigureQuickActionId
  label: string
  /** Why it cannot run now; null when it can. */
  disabledReason: string | null
}

type CanvasElement = {
  id: string
  type: string
  isDeleted?: boolean
  customData?: Record<string, unknown> | null
}

/** A quick action's name in the current language; the turn bar and dialogs show it. */
export function actionLabel(id: FigureQuickActionId): string {
  switch (id) {
    case 'draw-method':
      return translate('research.figures.quick.drawMethod', 'Draw from the method section')
    case 'clean-up':
      return translate('research.figures.quick.cleanUp', 'Clean up for the paper')
    case 'sketch':
      return translate('research.figures.quick.sketch', 'Turn my sketch into a diagram')
    case 'plot':
      return translate('research.figures.quick.plot', 'Plot from Runs')
    case 'plot-dist':
      return translate('research.figures.quick.plotDist', 'Plot a distribution or trajectory')
    case 'recreate':
      return translate('research.figures.quick.recreate', 'Recreate from image')
  }
}
const ORDER: readonly FigureQuickActionId[] = [
  'draw-method',
  'recreate',
  'clean-up',
  'sketch',
  'plot',
  'plot-dist'
]
const PRIMARY: Record<FigureCanvasState, readonly FigureQuickActionId[]> = {
  none: ['draw-method', 'plot'],
  empty: ['draw-method', 'recreate'],
  sketch: ['sketch', 'clean-up'],
  drawn: ['clean-up', 'draw-method'],
  plot: ['plot-dist', 'plot']
}

/** Kit photos and math are drawn images; a sketch is freehand or an image the user brought. */
function isSketch(element: CanvasElement): boolean {
  if (element.type === 'freedraw') {
    return true
  }
  const kit = Object.keys(element.customData ?? {}).some((key) => key.startsWith('aster'))
  return element.type === 'image' && !kit
}

export function figureCanvasState(elements: readonly CanvasElement[] | null): FigureCanvasState {
  if (!elements) {
    return 'none'
  }
  const content = elements.filter((element) => !element.isDeleted && element.id !== PAGE_FRAME_ID)
  if (!content.length) {
    return 'empty'
  }
  return content.some(isSketch) ? 'sketch' : 'drawn'
}

/** A plot is a Python script: the canvas actions wait for a diagram. */
function diagramOnly(state: FigureCanvasState): string | null {
  return state === 'plot'
    ? translate(
        'research.figures.quick.diagramOnly',
        'Open a diagram for this; a plot is edited through its script.'
      )
    : null
}

function disabledReason(id: FigureQuickActionId, state: FigureCanvasState): string | null {
  switch (id) {
    case 'draw-method':
    case 'plot':
    case 'plot-dist':
      return null
    case 'recreate':
      return state === 'none'
        ? translate('research.figures.quick.openFirstOrCreate', 'Open or create a figure first.')
        : diagramOnly(state)
    case 'clean-up':
      return state === 'none'
        ? translate('research.figures.quick.openFirst', 'Open a figure first.')
        : state === 'empty'
          ? translate('research.figures.quick.nothingToClean', 'Nothing to clean up yet.')
          : diagramOnly(state)
    case 'sketch':
      return state === 'none'
        ? translate('research.figures.quick.openFirst', 'Open a figure first.')
        : state === 'sketch'
          ? null
          : (diagramOnly(state) ??
            translate(
              'research.figures.quick.sketchFirst',
              'Paste or draw a sketch on the canvas first.'
            ))
  }
}

/** Two actions that fit what is on the canvas, and the rest for More, each with its reason. */
export function figureQuickActions(state: FigureCanvasState): {
  primary: FigureQuickAction[]
  more: FigureQuickAction[]
} {
  const action = (id: FigureQuickActionId): FigureQuickAction => ({
    id,
    label: actionLabel(id),
    disabledReason: disabledReason(id, state)
  })
  const primary = PRIMARY[state]
  return {
    primary: primary.map(action),
    more: ORDER.filter((id) => !primary.includes(id)).map(action)
  }
}
