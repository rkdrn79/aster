import type { LucideIcon } from 'lucide-react'
import type { CmdJQuickAction } from './quick-actions'

export function destination(
  id: string,
  title: string,
  description: string,
  icon: LucideIcon,
  keywords: string[],
  go: () => void | Promise<void>
): CmdJQuickAction {
  return {
    id: `research:${id}`,
    kind: 'action',
    title,
    description,
    icon,
    verbKeywords: ['go to', 'open', 'research', ...keywords],
    isAvailable: () => ({ available: true }),
    run: async () => {
      await go()
      return { status: 'ok' }
    }
  }
}

/** Marks a destination as one of the rows that head the empty palette. */
export function listed(
  action: CmdJQuickAction,
  listKind: NonNullable<CmdJQuickAction['listKind']>,
  tail?: string
): CmdJQuickAction {
  return tail ? { ...action, listKind, tail } : { ...action, listKind }
}
