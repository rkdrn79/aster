import { getIntlLocale, translate } from '@/i18n/i18n'

function narrow(value: number, unit: 'minute' | 'hour' | 'day'): string {
  return new Intl.NumberFormat(getIntlLocale(), {
    style: 'unit',
    unit,
    unitDisplay: 'narrow'
  }).format(value)
}

/** "now / 5m / 3h / 2d" in English, "지금 / 5분 / 3시간 / 2일" in Korean. */
export function formatPhoneTimeAgo(ts: number, now = Date.now()): string {
  const delta = now - ts
  if (delta < 60_000) {
    return translate('web.phone.time.now', 'now')
  }
  const minutes = Math.floor(delta / 60_000)
  if (minutes < 60) {
    return narrow(minutes, 'minute')
  }
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? narrow(hours, 'hour') : narrow(Math.floor(hours / 24), 'day')
}
