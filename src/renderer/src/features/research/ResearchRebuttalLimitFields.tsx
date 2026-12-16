import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import type { RebuttalMeta } from '../../../../research-harness/research-rebuttal-model.mjs'
import {
  CUSTOM_REBUTTAL_PRESET,
  limitsWithVenuePreset,
  REBUTTAL_VENUE_PRESETS,
  rebuttalVenuePreset,
  type RebuttalVenuePreset
} from '../../../../research-harness/research-rebuttal-venues.mjs'

type UpdateMeta = (change: (meta: RebuttalMeta) => RebuttalMeta) => void

/** The venue's rule in one line; every preset asks the person to check this year's call. */
export function rebuttalPresetHint(preset: RebuttalVenuePreset): string {
  const values = {
    venue: preset.label,
    year: preset.year,
    limit: (preset.chars ?? 0).toLocaleString()
  }
  switch (preset.rule) {
    case 'reviewer':
      return translate(
        'research.rebuttal.limits.ruleReviewer',
        "{{venue}} {{year}}: {{limit}} characters per reviewer. Check this year's call.",
        values
      )
    case 'comment':
      return translate(
        'research.rebuttal.limits.ruleComment',
        "{{venue}} {{year}}: {{limit}} characters per OpenReview comment, and a longer reply can go in several. Check this year's call.",
        values
      )
    case 'paper':
      return translate(
        'research.rebuttal.limits.rulePaper',
        "{{venue}} {{year}}: one response of {{limit}} characters to all reviews, so write it as the general response. Check this year's call.",
        values
      )
    case 'pdf':
      return translate(
        'research.rebuttal.limits.rulePdf',
        "{{venue}}: a one-page PDF rebuttal, so no character limit. Check this year's call.",
        values
      )
  }
}

/** Where the limits come from: a venue preset, or the number the person types (Custom). */
export function RebuttalLimitFields({
  meta,
  general,
  readOnly,
  onUpdateMeta
}: {
  meta: RebuttalMeta
  /** The general response's limit instead of the reply limit. */
  general: boolean
  readOnly: boolean
  onUpdateMeta: UpdateMeta
}): React.JSX.Element {
  const preset = rebuttalVenuePreset(meta)
  const key = general ? 'generalChars' : 'replyChars'
  const label = translate('research.rebuttal.limits.label', 'Limits from')
  const custom = translate('research.rebuttal.limits.custom', 'Custom')
  return (
    <>
      <div className="space-y-1">
        <span id="rebuttal-limit-preset" className="block text-2xs text-muted-foreground">
          {label}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={readOnly}>
            <Button
              size="xs"
              variant="outline"
              aria-labelledby="rebuttal-limit-preset rebuttal-limit-preset-value"
            >
              <span id="rebuttal-limit-preset-value">{preset?.label ?? custom}</span>
              <ChevronDown aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            <DropdownMenuRadioGroup
              value={preset?.id ?? CUSTOM_REBUTTAL_PRESET}
              onValueChange={(id) =>
                onUpdateMeta((current) => ({
                  ...current,
                  limits: limitsWithVenuePreset(current.limits, id)
                }))
              }
            >
              {REBUTTAL_VENUE_PRESETS.map((entry) => (
                <DropdownMenuRadioItem key={entry.id} value={entry.id}>
                  {entry.label}
                </DropdownMenuRadioItem>
              ))}
              <DropdownMenuRadioItem value={CUSTOM_REBUTTAL_PRESET}>{custom}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {preset ? null : (
        <div className="space-y-1">
          <label htmlFor="rebuttal-reply-limit" className="block text-2xs text-muted-foreground">
            {general
              ? translate('research.rebuttal.assemble.generalLimit', 'General limit')
              : translate('research.rebuttal.assemble.replyLimit', 'Reply limit')}
          </label>
          <Input
            id="rebuttal-reply-limit"
            key={`${key}:${meta.limits[key]}`}
            type="number"
            min={200}
            max={100000}
            step={100}
            disabled={readOnly}
            className="h-6 w-24"
            defaultValue={meta.limits[key]}
            onBlur={(event) => {
              const value = Number(event.target.value)
              if (Number.isInteger(value) && value !== meta.limits[key]) {
                onUpdateMeta((current) => ({
                  ...current,
                  limits: { ...current.limits, [key]: value }
                }))
              }
            }}
          />
        </div>
      )}
    </>
  )
}

/** The chosen preset's rule under the fields; a PDF venue points to the one-page PDF. */
export function RebuttalLimitHint({
  meta,
  onOpenPdf
}: {
  meta: RebuttalMeta
  /** Absent where the view shows one output only. */
  onOpenPdf?: () => void
}): React.JSX.Element | null {
  const preset = rebuttalVenuePreset(meta)
  if (!preset) {
    return null
  }
  return (
    <p className="text-2xs text-muted-foreground" data-testid="rebuttal-limit-hint">
      {rebuttalPresetHint(preset)}
      {preset.rule === 'pdf' && onOpenPdf ? (
        <>
          {' '}
          <button
            type="button"
            className="text-foreground underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
            onClick={onOpenPdf}
          >
            {translate('research.rebuttal.limits.openPdf', 'Open the one-page PDF')}
          </button>
        </>
      ) : null}
    </p>
  )
}
