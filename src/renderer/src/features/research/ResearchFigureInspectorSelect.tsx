import type { InspectorContext } from './research-figure-inspector-registry'
import {
  canSelectSame,
  runSelectSame,
  selectedKinds,
  type SameKey
} from './research-figure-select-same'
import { InspectorHeading } from './ResearchFigureInspectorParts'
import { translate } from '@/i18n/i18n'

function knownKindName(kind: string): string | undefined {
  switch (kind) {
    case 'shape':
      return translate('research.figures.select.boxes', 'boxes')
    case 'arrow':
      return translate('research.figures.select.arrows', 'arrows')
    case 'text':
      return translate('research.figures.select.labels', 'labels')
    default:
      return undefined
  }
}

function kindName(kinds: readonly string[]): string {
  return kinds.length === 1
    ? (knownKindName(kinds[0]) ?? translate('research.figures.select.thisKind', 'of this kind'))
    : translate('research.figures.select.theseKinds', 'of these kinds')
}

/**
 * "Select same" (Figma's Select matching layers, Illustrator's Select › Same): from what is
 * selected, select every box, arrow or label in the figure with the same look, fill, line,
 * badge or text size, so one edit reaches all of them.
 */
export function InspectorSelectSection({
  context
}: {
  context: InspectorContext
}): React.JSX.Element {
  const keys: readonly [SameKey, string][] = [
    ['look', translate('research.figures.select.look', 'Look')],
    ['fill', translate('research.figures.select.fill', 'Fill')],
    ['line', translate('research.figures.select.line', 'Line')],
    ['badge', translate('research.figures.select.badge', 'Badge')],
    ['text', translate('research.figures.select.text', 'Text size')],
    [
      'kind',
      translate('research.figures.select.all', 'All {{kind}}', {
        kind: kindName(selectedKinds(context.selected, context.elements))
      })
    ]
  ]
  const shown = keys.filter(([key]) =>
    canSelectSame(key, context.selected, context.elements, context.style)
  )
  return (
    <div>
      <InspectorHeading aside={<span className="text-2xs text-muted-foreground">⌥⌘A</span>}>
        {translate('research.figures.select.heading', 'Select same')}
      </InspectorHeading>
      <div
        role="group"
        aria-label={translate('research.figures.select.heading', 'Select same')}
        className="flex flex-wrap gap-1 px-3"
      >
        {shown.map(([key, label]) => (
          <button
            key={key}
            type="button"
            title={translate(
              'research.figures.select.tip',
              'Select everything with the same {{what}}',
              {
                what:
                  key === 'kind'
                    ? translate('research.figures.select.kind', 'kind')
                    : label.toLowerCase()
              }
            )}
            className="h-6 rounded-md border border-border px-1.5 text-2xs text-foreground transition-colors duration-150 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
            onClick={() => {
              const api = context.api()
              if (api) {
                runSelectSame(api, key, context.style)
              }
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}
