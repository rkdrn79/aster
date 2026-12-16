import { useState } from 'react'
import { illustrationPalette } from '../../../../research-harness/research-figures-illustration-paint.mjs'
import type { InspectorContext } from './research-figure-inspector-registry'
import { illustrationRecord, isIllustration } from './research-figure-illustration'
import { restyleIllustrations } from './research-figure-illustration-edit'
import { InspectorChip, InspectorHeading } from './ResearchFigureInspectorParts'
import { translate } from '@/i18n/i18n'

/** The house looks, the same for every illustration in a figure. */
function looks(): readonly (readonly [string, string])[] {
  return [
    ['flat', translate('research.figures.illustration.flat', 'Flat')],
    ['tonal', translate('research.figures.illustration.tonal', 'Tonal')],
    ['line', translate('research.figures.illustration.line', 'Line')],
    ['mono', translate('research.figures.illustration.mono', 'Mono')]
  ]
}
/** What an illustration's accent part can take: ours, the other actor, quiet, right, wrong. */
function accentRoles(): readonly (readonly [string, string])[] {
  return [
    ['accent', translate('research.figures.illustration.accent', 'Accent')],
    ['second', translate('research.figures.illustration.second', 'Second')],
    ['neutral', translate('research.figures.illustration.gray', 'Gray')],
    ['good', translate('research.figures.illustration.good', 'Good')],
    ['bad', translate('research.figures.illustration.bad', 'Bad')]
  ]
}

/** The look of the figure's illustrations and the colour role of the selected one's accent. */
export function InspectorIllustrationSection({
  context
}: {
  context: InspectorContext
}): React.JSX.Element | null {
  const [error, setError] = useState<string | null>(null)
  const selected = context.selected.filter(isIllustration)
  const first = selected[0] ? illustrationRecord(selected[0]) : null
  if (!first) {
    return null
  }
  const run = (work: Promise<number>): void => {
    setError(null)
    work.catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
  }
  const accent = first.roles.accent ?? 'accent'
  const ramps = illustrationPalette(context.style).ramps
  const swatch = (role: string): string => ramps[role]?.[4] ?? context.style.strong
  return (
    <div>
      <InspectorHeading>
        {translate('research.figures.illustration.heading', 'Illustration')}
      </InspectorHeading>
      <div
        className="grid grid-cols-4 gap-1 px-3"
        role="group"
        aria-label={translate('research.figures.illustration.look', 'Illustration look')}
      >
        {looks().map(([look, label]) => (
          <InspectorChip
            key={look}
            pressed={(first.look ?? 'flat') === look}
            label={label}
            title={translate(
              'research.figures.illustration.lookTip',
              '{{label}}: every illustration in this figure',
              { label }
            )}
            onClick={() => {
              const api = context.api()
              if (!api) {
                return
              }
              // Why every illustration: one look per figure keeps mixed sources one hand.
              const all = new Set(
                context.elements.filter(isIllustration).map((element) => element.id)
              )
              run(
                restyleIllustrations(
                  api,
                  all,
                  (record) => ({ ...record, look }),
                  context.style,
                  context.commit,
                  look
                )
              )
            }}
          />
        ))}
      </div>
      <div
        className="flex flex-wrap items-center gap-1 px-3 pt-2"
        role="group"
        aria-label={translate('research.figures.illustration.accentPart', 'Accent part')}
      >
        <span className="mr-1 text-xs text-muted-foreground">
          {translate('research.figures.illustration.accentPart', 'Accent part')}
        </span>
        {accentRoles().map(([role, label]) => (
          <InspectorChip
            key={role}
            pressed={accent === role}
            label={label}
            title={translate(
              'research.figures.illustration.paintAccent',
              'Paint the accent part {{label}}',
              { label: label.toLowerCase() }
            )}
            onClick={() => {
              const api = context.api()
              if (!api) {
                return
              }
              const ids = new Set(selected.map((element) => element.id))
              run(
                restyleIllustrations(
                  api,
                  ids,
                  (record) => ({ ...record, roles: { ...record.roles, accent: role } }),
                  context.style,
                  context.commit
                )
              )
            }}
          >
            <span
              aria-hidden
              className="size-2.5 rounded-full"
              style={{ background: swatch(role) }}
            />
          </InspectorChip>
        ))}
      </div>
      {error ? (
        <p role="alert" className="px-3 pt-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
