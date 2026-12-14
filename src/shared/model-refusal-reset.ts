// Source: the reset grammar follows Hermes Agent's `reset_delay_from_message` (NousResearch/hermes-agent,
// MIT, (c) 2025 Nous Research), with the clock forms Claude Code prints. See THIRD_PARTY_NOTICES.md.

// ---------------------------------------------------------------------------------------------
// When does the provider say the limit lifts? Grammar after Hermes' `reset_delay_from_message`,
// with the clock forms Claude Code prints ("resets 3pm", "resets at 3pm (America/New_York)").
// ---------------------------------------------------------------------------------------------

const MAX_RESET_WAIT_MS = 31 * 24 * 60 * 60 * 1000

const DURATION =
  /(?:resets?|try\s+again|retry|available(?:\s+again)?|will\s+reset)\s+(?:in|after)\s+(?:(\d+(?:\.\d+)?)\s*(?:d|days?)(?![a-z])\s*,?\s*)?(?:(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?)(?![a-z])\s*,?\s*)?(?:(\d+(?:\.\d+)?)\s*(?:m|mins?|minutes?)(?![a-z])\s*,?\s*)?(?:(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)(?![a-z]))?/iu
const RETRY_AFTER_SECONDS = /retry[- ]after:?\s+(\d+(?:\.\d+)?)\s*(?:s\b|sec|secs|seconds)?/iu
const RESETS_IN_SECONDS_FIELD = /resets_in_seconds\W{1,4}(\d+(?:\.\d+)?)/iu
const RESET_ISO =
  /(?:resets?|try\s+again|retry|available(?:\s+again)?)\s+(?:at|on)\s+(\d{4}-\d{2}-\d{2}[t ]\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:z|[+-]\d{2}:?\d{2})?)/iu
const RESET_CLOCK =
  /(?:resets?|will\s+reset|try\s+again|available(?:\s+again)?)\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?:\s*\(([^)]{1,40})\))?/iu
const RESET_EPOCH = /usage limit reached\|(\d{9,13})/iu

function zoneOffsetMs(at: number, zone: string): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).formatToParts(new Date(at))
    const field = (type: string): number =>
      Number(parts.find((part) => part.type === type)?.value ?? '0')
    const asUtc = Date.UTC(
      field('year'),
      field('month') - 1,
      field('day'),
      field('hour'),
      field('minute'),
      field('second')
    )
    return asUtc - Math.floor(at / 1000) * 1000
  } catch {
    return null
  }
}

/** The next time the wall clock in `zone` (or this machine) reads `hour:minute`. */
function nextClockTime(
  now: number,
  hour: number,
  minute: number,
  zone: string | undefined
): number | null {
  const offset = zone ? zoneOffsetMs(now, zone) : -new Date(now).getTimezoneOffset() * 60_000
  if (offset === null) {
    return null
  }
  const local = new Date(now + offset)
  let target =
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), hour, minute) - offset
  if (target <= now) {
    target += 24 * 60 * 60 * 1000
  }
  return target
}

/** Epoch ms the provider says the limit lifts, or undefined when its words name none within a month. */
export function providerResetAt(text: string, now: number): number | undefined {
  const within = (at: number | null | undefined): number | undefined =>
    at !== null &&
    at !== undefined &&
    Number.isFinite(at) &&
    at > now &&
    at - now <= MAX_RESET_WAIT_MS
      ? at
      : undefined
  const epoch = RESET_EPOCH.exec(text)?.[1]
  if (epoch) {
    const value = Number(epoch)
    return within(value < 1e11 ? value * 1000 : value)
  }
  const retryAfter = RETRY_AFTER_SECONDS.exec(text)?.[1]
  if (retryAfter) {
    return within(now + Number(retryAfter) * 1000)
  }
  const field = RESETS_IN_SECONDS_FIELD.exec(text)?.[1]
  if (field) {
    return within(now + Number(field) * 1000)
  }
  const duration = DURATION.exec(text)
  if (duration?.slice(1).some(Boolean)) {
    const [days, hours, minutes, seconds] = duration.slice(1).map((part) => Number(part ?? 0))
    return within(now + (days * 86_400 + hours * 3_600 + minutes * 60 + seconds) * 1000)
  }
  const iso = RESET_ISO.exec(text)?.[1]
  if (iso) {
    const normalized = iso.toUpperCase().replace(' ', 'T')
    const at = Date.parse(
      /(?:Z|[+-]\d{2}:?\d{2})$/u.test(normalized) ? normalized : `${normalized}Z`
    )
    return within(at)
  }
  const clock = RESET_CLOCK.exec(text)
  if (clock) {
    const hour12 = Number(clock[1])
    const minute = Number(clock[2] ?? 0)
    if (hour12 >= 1 && hour12 <= 12 && minute <= 59) {
      const hour = (hour12 % 12) + (clock[3].toLowerCase() === 'pm' ? 12 : 0)
      return within(nextClockTime(now, hour, minute, clock[4]?.trim()))
    }
  }
  return undefined
}
