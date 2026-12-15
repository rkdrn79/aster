import { getIntlLocale } from '@/i18n/i18n'

function narrow(value: number, unit: 'minute' | 'hour' | 'day'): string {
  return new Intl.NumberFormat(getIntlLocale(), {
    style: 'unit',
    unit,
    unitDisplay: 'narrow'
  }).format(value)
}

/**
 * How long something has waited, in the UI language's own short units: `45m`, `3h`, `2d` in
 * English, `45분`, `3시간`, `2일` in Korean. Minutes up to two hours, then hours up to two days.
 */
export function phoneInboxDuration(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / 60_000))
  if (minutes < 120) {
    return narrow(minutes, 'minute')
  }
  const hours = Math.floor(minutes / 60)
  return hours < 48 ? narrow(hours, 'hour') : narrow(Math.floor(hours / 24), 'day')
}
