import { getIntlLocale } from '@/i18n/i18n'
import type {
  ResearchTokenStepKind,
  ResearchTokenUsageStep
} from '../../../../shared/research/research-token-usage-api'

export const TOKEN_STEP_LABELS: Record<ResearchTokenStepKind, string> = {
  'job-wait': 'Job waits',
  'file-read': 'File reads',
  search: 'Searches',
  edit: 'Edits',
  command: 'Other commands',
  subagent: 'Subagents',
  'user-message': 'Your messages',
  other: 'Other'
}

export const TOKEN_STEP_HINTS: Record<ResearchTokenStepKind, string> = {
  'job-wait': 'sleep, squeue, sacct, nvidia-smi, reading a job log',
  'file-read': 'Read, cat, sed -n, head',
  search: 'Grep, Glob, grep, find, ls, git status or diff',
  edit: 'Edit, Write, sed -i, cat > file',
  command: 'any other shell command, such as running a script',
  subagent: 'a subagent returning its answer',
  'user-message': 'a message typed into the chat',
  other: 'other tools, the first call, the call after a compaction'
}

/**
 * Fill of each step kind in the breakdown bar. Fixed per kind so a kind keeps its shade when the
 * order changes; job waits, the step Aster can remove, carry the accent and the rest stay ink.
 */
export const TOKEN_STEP_FILLS: Record<ResearchTokenStepKind, string> = {
  'job-wait': 'bg-primary',
  'file-read': 'bg-foreground/75',
  search: 'bg-foreground/55',
  edit: 'bg-foreground/40',
  command: 'bg-foreground/28',
  subagent: 'bg-foreground/20',
  'user-message': 'bg-foreground/14',
  other: 'bg-foreground/9'
}

export function formatTokens(value: number): string {
  return new Intl.NumberFormat(getIntlLocale(), {
    notation: 'compact',
    maximumSignificantDigits: 3
  }).format(value)
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat(getIntlLocale()).format(value)
}

export function formatShare(part: number, whole: number): string {
  if (whole <= 0) {
    return '0%'
  }
  const share = (part / whole) * 100
  return share > 0 && share < 1 ? '<1%' : `${Math.round(share)}%`
}

export function formatBytes(bytes: number): string {
  return new Intl.NumberFormat(getIntlLocale(), {
    style: 'unit',
    unit: bytes >= 1e9 ? 'gigabyte' : 'megabyte',
    maximumFractionDigits: 1
  }).format(bytes >= 1e9 ? bytes / 1e9 : bytes / 1e6)
}

/** Steps with any calls, largest cache read first. */
export function shownSteps(steps: readonly ResearchTokenUsageStep[]): ResearchTokenUsageStep[] {
  return steps
    .filter((step) => step.calls > 0)
    .sort((left, right) => right.cacheRead - left.cacheRead)
}
