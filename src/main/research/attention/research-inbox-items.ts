import { createHash } from 'node:crypto'
import {
  RESEARCH_INBOX_DECIDE_METHODS,
  researchInboxItemSchema,
  type ResearchInboxItem,
  type ResearchInboxItemKind,
  type ResearchInboxRef,
  type ResearchInboxTitleWords
} from '../../../shared/research/research-inbox'
import { researchContentHash } from './research-decision-binding'

/** The workspace an item belongs to, as the phone names it (`id:<worktreeId>`) and shows it. */
export type ResearchInboxTarget = { worktreeId: string; projectName: string }

/** Pushed at once instead of waiting for the batch window (docs/ASTER-MAC-OFF.md D4). */
const HIGH_URGENCY: ReadonlySet<ResearchInboxItemKind> = new Set([
  'graph-node',
  'placement',
  'held-job',
  'escalation'
])

const MAX_ID = 600
const MAX_TITLE = 400

/** `<kind>:<worktreeId>:<key>`, stable while the record waits; hashed when a path makes it long. */
export function researchInboxItemId(
  kind: ResearchInboxItemKind,
  worktreeId: string,
  key: string
): string {
  const id = `${kind}:${worktreeId}:${key}`
  return id.length <= MAX_ID
    ? id
    : `${kind}:${createHash('sha256').update(`${worktreeId}\0${key}`).digest('hex').slice(0, 40)}`
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`
}

const MAX_PARAM = 400

/** The values a title phrase names, each as short as the contract allows. */
function clipParams(params: ResearchInboxTitleWords['params']): ResearchInboxTitleWords['params'] {
  return params
    ? Object.fromEntries(
        Object.entries(params).map(([name, value]) => [
          name,
          typeof value === 'string' ? clip(value, MAX_PARAM) : value
        ])
      )
    : undefined
}

/**
 * One inbox item, or null when its ids do not fit the contract (a record this build would refuse
 * to decide anyway). `record` is what the deciding method binds: the record as its list shows it.
 */
export function buildResearchInboxItem<K extends ResearchInboxItemKind>(
  kind: K,
  target: ResearchInboxTarget,
  input: {
    key: string
    ref: ResearchInboxRef<K>
    /** The English title, which a client without `words` shows as is. */
    title: string
    /** The phrase behind `title`, when the host built it, for a client to say in its language. */
    words?: ResearchInboxTitleWords
    at: string
    record: unknown
  }
): ResearchInboxItem | null {
  const parsed = researchInboxItemSchema.safeParse({
    id: researchInboxItemId(kind, target.worktreeId, input.key),
    kind,
    worktreeId: target.worktreeId,
    projectName: clip(target.projectName, 200),
    ref: input.ref,
    title: clip(input.title, MAX_TITLE),
    ...(input.words
      ? { titleKey: input.words.key, titleParams: clipParams(input.words.params) }
      : {}),
    at: input.at.slice(0, 64),
    contentHash: researchContentHash(input.record),
    urgency: HIGH_URGENCY.has(kind) ? 'high' : 'normal',
    decideMethod: RESEARCH_INBOX_DECIDE_METHODS[kind]
  })
  return parsed.success ? parsed.data : null
}

/** Newest first, then by kind and id, so a list reads the same on every client. */
export function sortResearchInboxItems(items: ResearchInboxItem[]): ResearchInboxItem[] {
  return items.toSorted(
    (left, right) =>
      right.at.localeCompare(left.at) ||
      left.kind.localeCompare(right.kind) ||
      left.id.localeCompare(right.id)
  )
}
