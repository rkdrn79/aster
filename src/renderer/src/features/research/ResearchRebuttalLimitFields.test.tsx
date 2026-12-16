// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  newRebuttalMeta,
  parseRebuttalMeta,
  type RebuttalMeta
} from '../../../../research-harness/research-rebuttal-model.mjs'
import { rebuttalCharLimits } from '../../../../research-harness/research-rebuttal-venues.mjs'
import { RebuttalLimitFields, RebuttalLimitHint } from './ResearchRebuttalLimitFields'
import { CharMeter } from './ResearchRebuttalOutputCard'

function meta(limits: Partial<RebuttalMeta['limits']> = {}): RebuttalMeta {
  const base = newRebuttalMeta({ name: 'Round 1', now: '', replyChars: 4200 })
  return parseRebuttalMeta({ ...base, limits: { ...base.limits, ...limits } })
}

afterEach(cleanup)

describe('the character meter follows the venue preset', () => {
  it('shows used / limit against the preset, and red only over a cap that cannot be split', () => {
    const neurips = rebuttalCharLimits(meta({ preset: 'neurips' })).reply
    render(<CharMeter chars={10_500} {...neurips} />)
    expect(screen.getByText('10,500 / 10,000')).toHaveClass('text-destructive')
    expect(screen.getByRole('meter')).toHaveAttribute(
      'aria-valuetext',
      '500 characters over the limit'
    )
    cleanup()
    const iclr = rebuttalCharLimits(meta({ preset: 'iclr' })).reply
    render(<CharMeter chars={12_000} {...iclr} />)
    expect(screen.getByText('12,000 / 5,000')).not.toHaveClass('text-destructive')
    expect(screen.getByRole('meter')).toHaveAttribute(
      'aria-valuetext',
      'Post it as 3 comments of up to 5,000 characters'
    )
  })

  it('shows only the count on a one-page-PDF venue', () => {
    render(<CharMeter chars={1234} {...rebuttalCharLimits(meta({ preset: 'cvf' })).reply} />)
    expect(screen.getByText('1,234 characters')).toHaveAttribute(
      'title',
      'No character limit: this venue takes a one-page PDF'
    )
    expect(screen.queryByRole('meter')).toBeNull()
  })

  it('keeps an old rebuttal as Custom with its typed number', () => {
    render(<CharMeter chars={100} {...rebuttalCharLimits(meta()).reply} />)
    expect(screen.getByText('100 / 4,200')).toBeInTheDocument()
  })
})

describe('limit fields in Finish', () => {
  it('offers the typed number only for Custom, and the rule for a preset', () => {
    const onUpdateMeta = vi.fn()
    render(
      <RebuttalLimitFields
        meta={meta()}
        general={false}
        readOnly={false}
        onUpdateMeta={onUpdateMeta}
      />
    )
    expect(screen.getByRole('button', { name: 'Limits from Custom' })).toBeInTheDocument()
    expect(screen.getByLabelText('Reply limit')).toHaveValue(4200)
    cleanup()
    render(
      <>
        <RebuttalLimitFields
          meta={meta({ preset: 'neurips' })}
          general={false}
          readOnly={false}
          onUpdateMeta={onUpdateMeta}
        />
        <RebuttalLimitHint meta={meta({ preset: 'neurips' })} />
      </>
    )
    expect(screen.getByRole('button', { name: 'Limits from NeurIPS' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Reply limit')).toBeNull()
    expect(screen.getByTestId('rebuttal-limit-hint')).toHaveTextContent(
      "NeurIPS 2026: 10,000 characters per reviewer. Check this year's call."
    )
  })

  it('stores the picked preset with its numbers, so the rebuttal reads the same after a reload', async () => {
    const onUpdateMeta = vi.fn<(change: (current: RebuttalMeta) => RebuttalMeta) => void>()
    const before = meta()
    render(
      <RebuttalLimitFields
        meta={before}
        general={false}
        readOnly={false}
        onUpdateMeta={onUpdateMeta}
      />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Limits from Custom' }))
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'NeurIPS' }))
    const change = onUpdateMeta.mock.lastCall?.[0]
    expect(change?.(before).limits).toEqual({
      ...before.limits,
      preset: 'neurips',
      replyChars: 10_000,
      generalChars: 10_000
    })
  })

  it('points a one-page-PDF venue to the PDF instead of a number', () => {
    const onOpenPdf = vi.fn()
    render(<RebuttalLimitHint meta={meta({ preset: 'cvf' })} onOpenPdf={onOpenPdf} />)
    expect(screen.getByTestId('rebuttal-limit-hint')).toHaveTextContent(
      "CVPR/ICCV/ECCV: a one-page PDF rebuttal, so no character limit. Check this year's call."
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open the one-page PDF' }))
    expect(onOpenPdf).toHaveBeenCalled()
  })
})
