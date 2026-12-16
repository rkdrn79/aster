import { useState } from 'react'
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  type LucideIcon
} from 'lucide-react'
import { FIGURE_UNITS_PER_POINT } from '../../../../research-harness/research-figures-model.mjs'
import {
  alignUnits,
  distributeUnits,
  setUnitsGap,
  uniformGap,
  unitsBox,
  type AlignEdge,
  type DistributeAxis
} from './research-figure-align'
import { selectionUnits } from './research-figure-geometry-edit'
import type { InspectorContext } from './research-figure-inspector-registry'
import { InspectorHeading, InspectorNumber } from './ResearchFigureInspectorParts'
import { translate } from '@/i18n/i18n'

type Target = 'selection' | 'page'

/** "Align left edges to the page": the edge's label, then what it lines up with. */
function alignTo(label: string, target: Target): string {
  return target === 'page'
    ? translate('research.figures.align.toPage', '{{label}} to the page', { label })
    : translate('research.figures.align.toSelection', '{{label}} to the selection', { label })
}

/** Eight icon buttons fit the Inspector's 248 px in one row. */
const ICON_BUTTON =
  'flex h-7 w-[26px] shrink-0 items-center justify-center rounded-lg transition-colors duration-150 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5 [&_svg]:text-muted-foreground'

// Why getters: the label follows the language when it is read, not when the module loads.
const EDGES: readonly { edge: AlignEdge; readonly label: string; icon: LucideIcon }[] = [
  {
    edge: 'left',
    get label() {
      return translate('research.figures.align.left', 'Align left edges')
    },
    icon: AlignStartVertical
  },
  {
    edge: 'center',
    get label() {
      return translate('research.figures.align.center', 'Align centres (horizontally)')
    },
    icon: AlignCenterVertical
  },
  {
    edge: 'right',
    get label() {
      return translate('research.figures.align.right', 'Align right edges')
    },
    icon: AlignEndVertical
  },
  {
    edge: 'top',
    get label() {
      return translate('research.figures.align.top', 'Align top edges')
    },
    icon: AlignStartHorizontal
  },
  {
    edge: 'middle',
    get label() {
      return translate('research.figures.align.middle', 'Align middles (vertically)')
    },
    icon: AlignCenterHorizontal
  },
  {
    edge: 'bottom',
    get label() {
      return translate('research.figures.align.bottom', 'Align bottom edges')
    },
    icon: AlignEndHorizontal
  }
]
const SPREAD: readonly { axis: DistributeAxis; readonly label: string; icon: LucideIcon }[] = [
  {
    axis: 'x',
    get label() {
      return translate('research.figures.align.across', 'Equal gaps across')
    },
    icon: AlignHorizontalDistributeCenter
  },
  {
    axis: 'y',
    get label() {
      return translate('research.figures.align.down', 'Equal gaps down')
    },
    icon: AlignVerticalDistributeCenter
  }
]

/**
 * Align and spacing for the selection, as Figma's and PowerPoint's align rows: edges and centres
 * against the selection or the page, equal gaps, and the gap itself in points.
 */
export function InspectorAlignSection({
  context
}: {
  context: InspectorContext
}): React.JSX.Element {
  const [chosen, setChosen] = useState<Target>('selection')
  const units = selectionUnits(context.selected, context.elements)
  // Why: one item has nothing to line up with but the page (PowerPoint's "Align to Slide").
  const target: Target = units.length < 2 ? 'page' : chosen
  const reference = target === 'page' ? context.page : unitsBox(units)
  const spacing = uniformGap(units)
  const run = (edit: (elements: readonly ExcalidrawElement[]) => ExcalidrawElement[]): void => {
    const elements = context.api()?.getSceneElementsIncludingDeleted()
    if (elements) {
      context.commit(edit(elements))
    }
  }
  return (
    <div>
      <InspectorHeading
        aside={
          <div
            role="radiogroup"
            aria-label={translate('research.figures.align.alignTo', 'Align to')}
            className="flex text-2xs"
          >
            {(['selection', 'page'] as const).map((entry) => (
              <button
                key={entry}
                type="button"
                role="radio"
                aria-checked={target === entry}
                disabled={entry === 'selection' && units.length < 2}
                className="rounded px-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-40 aria-checked:text-foreground aria-checked:underline"
                onClick={() => setChosen(entry)}
              >
                {entry === 'selection'
                  ? translate('research.figures.align.selection', 'Selection')
                  : translate('research.figures.align.page', 'Page')}
              </button>
            ))}
          </div>
        }
      >
        {translate('research.figures.align.heading', 'Align')}
      </InspectorHeading>
      <div
        role="group"
        aria-label={translate('research.figures.align.heading', 'Align')}
        className="flex items-center px-2"
      >
        {EDGES.map(({ edge, label, icon: Icon }) => (
          <button
            key={edge}
            type="button"
            className={ICON_BUTTON}
            aria-label={alignTo(label, target)}
            title={alignTo(label, target)}
            disabled={!reference || !units.length}
            onClick={() => {
              if (reference) {
                run((elements) => alignUnits(elements, units, edge, reference))
              }
            }}
          >
            <Icon aria-hidden />
          </button>
        ))}
        <span className="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden />
        {SPREAD.map(({ axis, label, icon: Icon }) => (
          <button
            key={axis}
            type="button"
            className={ICON_BUTTON}
            aria-label={label}
            title={
              units.length < 3
                ? translate('research.figures.align.need3', '{{label}} (select 3 or more)', {
                    label
                  })
                : label
            }
            disabled={units.length < 3}
            onClick={() => run((elements) => distributeUnits(elements, units, axis))}
          >
            <Icon aria-hidden />
          </button>
        ))}
      </div>
      {units.length >= 2 ? (
        <div className="grid grid-cols-2 gap-1 px-3 pt-1">
          <InspectorNumber
            label={translate('research.figures.align.gap', 'Gap')}
            value={spacing.gap === null ? null : spacing.gap / FIGURE_UNITS_PER_POINT}
            mixed={spacing.gap === null}
            step={1}
            bigStep={8}
            digits={1}
            onCommit={(pt) =>
              run((elements) => setUnitsGap(elements, units, pt * FIGURE_UNITS_PER_POINT))
            }
          />
          <span className="self-center text-2xs text-muted-foreground">
            {spacing.axis === 'x'
              ? translate('research.figures.align.ptAcross', 'pt across')
              : translate('research.figures.align.ptDown', 'pt down')}
          </span>
        </div>
      ) : null}
    </div>
  )
}
