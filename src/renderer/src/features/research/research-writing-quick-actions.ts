// The Writing agent pane's quick actions and when each can run.
import { translate } from '@/i18n/i18n'

export type WritingQuickActionId =
  | 'method-from-code'
  | 'intro-from-skeleton'
  | 'results-from-runs'
  | 'tighten'
  | 'check'

export type WritingQuickAction = {
  id: WritingQuickActionId
  label: string
  /** One line for starter cards and tooltips. */
  detail: string
  /** Why it cannot run now; null when it can. */
  disabledReason: string | null
}

export type WritingQuickActionState = {
  hasManuscript: boolean
  hasSelection: boolean
  /** The harness bridge answers (local projects with a current preload). */
  harness: boolean
}

// Why a function: the labels follow the interface language, which can change after this module loads.
const actions = (): readonly Omit<WritingQuickAction, 'disabledReason'>[] => [
  {
    id: 'method-from-code',
    label: translate('research.writing.quick.method', 'Write method from code'),
    detail: translate(
      'research.writing.quick.methodDetail',
      'Reads the folders you pick, asks what code cannot show'
    )
  },
  {
    id: 'intro-from-skeleton',
    label: translate('research.writing.quick.intro', 'Write intro from skeleton'),
    detail: translate(
      'research.writing.quick.introDetail',
      'Five-line logic you confirm, then the introduction'
    )
  },
  {
    id: 'results-from-runs',
    label: translate('research.writing.quick.results', 'Draft results from Runs'),
    detail: translate(
      'research.writing.quick.resultsDetail',
      'Every number through a claim tied to its Run'
    )
  },
  {
    id: 'tighten',
    label: translate('research.writing.quick.tighten', 'Tighten selection'),
    detail: translate(
      'research.writing.quick.tightenDetail',
      'Shorter, scoped and cited, without losing a claim'
    )
  },
  {
    id: 'check',
    label: translate('research.writing.menu.check', 'Check writing'),
    detail: translate(
      'research.writing.quick.checkDetail',
      'Lints citations, references, notation and claims'
    )
  }
]

function disabledReason(id: WritingQuickActionId, state: WritingQuickActionState): string | null {
  if (!state.hasManuscript) {
    return translate('research.writing.quick.needMain', 'Set the main TeX file first.')
  }
  switch (id) {
    case 'tighten':
      return state.hasSelection
        ? null
        : translate(
            'research.writing.quick.needSelection',
            'Select a passage in the TeX source first.'
          )
    case 'check':
      return state.harness
        ? null
        : translate(
            'research.writing.quick.localOnly',
            'Writing check runs on local projects only.'
          )
    case 'method-from-code':
    case 'intro-from-skeleton':
    case 'results-from-runs':
      return null
  }
}

export function writingQuickActions(state: WritingQuickActionState): WritingQuickAction[] {
  return actions().map((action) => ({
    ...action,
    disabledReason: disabledReason(action.id, state)
  }))
}

/** The actions a new chat starts from: drafting ones, not edits of text that must exist first. */
export const WRITING_STARTER_ACTIONS: readonly WritingQuickActionId[] = [
  'method-from-code',
  'intro-from-skeleton',
  'results-from-runs'
]

/** A folder the person typed: project-relative, no absolute path and no `..`; null otherwise. */
export function writingCodeFolderInput(value: string): string | null {
  const folder = value
    .trim()
    .replace(/^\.\/+/, '')
    .replace(/\/+$/, '')
  if (!folder || folder.startsWith('/') || folder.split('/').includes('..')) {
    return null
  }
  return folder
}
