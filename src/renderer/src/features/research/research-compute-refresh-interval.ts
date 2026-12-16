import { translate } from '@/i18n/i18n'

// Why per device: how often this computer polls the cluster is a local preference.
const STORAGE_KEY = 'aster.research.compute.refreshIntervalMs'

// Why 30s default: squeue/sinfo hit the cluster controller, which shared clusters ask users not to poll hard.
export const DEFAULT_COMPUTE_REFRESH_INTERVAL_MS = 30_000

/** 0 means auto-refresh is off; the Refresh button still reads on demand. */
const OFFERED_INTERVALS_MS: readonly number[] = [
  0, 15_000, 30_000, 60_000, 120_000, 300_000, 600_000
]

/** The menu's choices, labelled when asked so they follow the UI language. */
export function computeRefreshIntervalOptions(): { ms: number; label: string }[] {
  return OFFERED_INTERVALS_MS.map((ms) => ({ ms, label: computeRefreshIntervalLabel(ms) }))
}

function computeRefreshIntervalLabel(ms: number): string {
  switch (ms) {
    case 0:
      return translate('research.computePage.refreshSelect.off', 'Auto-refresh off')
    case 15_000:
      return translate('research.computePage.refreshSelect.s15', 'Every 15 seconds')
    case 30_000:
      return translate('research.computePage.refreshSelect.s30', 'Every 30 seconds')
    case 60_000:
      return translate('research.computePage.refreshSelect.m1', 'Every minute')
    case 120_000:
      return translate('research.computePage.refreshSelect.m2', 'Every 2 minutes')
    case 300_000:
      return translate('research.computePage.refreshSelect.m5', 'Every 5 minutes')
    default:
      return translate('research.computePage.refreshSelect.m10', 'Every 10 minutes')
  }
}

function isOfferedInterval(ms: number): boolean {
  return OFFERED_INTERVALS_MS.includes(ms)
}

export function readComputeRefreshInterval(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw === null ? Number.NaN : Number(raw)
    return isOfferedInterval(parsed) ? parsed : DEFAULT_COMPUTE_REFRESH_INTERVAL_MS
  } catch {
    return DEFAULT_COMPUTE_REFRESH_INTERVAL_MS
  }
}

export function writeComputeRefreshInterval(ms: number): void {
  if (!isOfferedInterval(ms)) {
    return
  }
  try {
    localStorage.setItem(STORAGE_KEY, String(ms))
  } catch {
    // Storage can be full or disabled; the choice then lasts for this session only.
  }
}
