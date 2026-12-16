import { basename } from 'node:path'
import type {
  ResearchAttentionSignal,
  ResearchInboxItem,
  ResearchInboxItemKind,
  ResearchInboxList
} from '../../../shared/research/research-inbox'
import type { ResearchWatch } from '../../../shared/research/research-run-watch'
import { getRepoIdFromWorktreeId, getRepoMainWorktreeId } from '../../../shared/worktree/id'
import { isDescendantOrEqual } from '../../ipc/filesystem-path-containment'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { researchGraphProject } from '../graph/research-graph-api'
import type { ResearchMirrorStore } from '../mirror/research-mirror-store'
import { readResearchProjectCatalog } from '../research-project-catalog-read'
import { resolveResearchProjectRoot } from '../research-project-files'
import type { ResearchAttentionStateStore } from './research-attention-state'
import { ResearchRecordChangedError } from './research-decision-binding'
import {
  graphInboxItems,
  parkedWatchInboxItems,
  pausedRemoteRunItems,
  signalInboxItems,
  watchInboxItems
} from './research-inbox-host'
import { sortResearchInboxItems, type ResearchInboxTarget } from './research-inbox-items'
import { researchRecordInboxItems, type ResearchClaimsReading } from './research-inbox-records'
import type { ResearchProjectRoot } from '../research-project-files'

// docs/ASTER-MAC-OFF.md D4: one inbox per host, derived from records on every read, so nothing is
// lost while no client is connected: the desktop or the phone sees it when it next looks.

export type ResearchAttentionRuntime = Pick<
  OrcaRuntimeService,
  'resolveRuntimeFileTarget' | 'requireStore' | 'listVisibleRepos' | 'getRuntimeId'
>

export type ResearchAttentionDeps = {
  state: ResearchAttentionStateStore
  mirrors: ResearchMirrorStore
  watches: () => Promise<readonly ResearchWatch[]>
  /** Null where no desktop carries Runs (the desktop itself); else whether one is attached now. */
  desktopAttached: (runtime: ResearchAttentionRuntime) => boolean | null
  claims: (root: ResearchProjectRoot) => Promise<ResearchClaimsReading | null>
  /** A chat's name from this host's chat records, for a closed chat's waiting results. */
  chatName?: (sessionId: string) => string | null
  now: () => Date
}

/** New items of these kinds are pushed; escalations and watch problems push as notices instead. */
export const RESEARCH_PUSHED_INBOX_KINDS: ReadonlySet<ResearchInboxItemKind> = new Set([
  'proposal',
  'placement',
  'mirror',
  'plan',
  'memory',
  'graph-node',
  'graph-stuck',
  'claim-mismatch',
  'skeleton',
  'held-job',
  'remote-run-paused',
  'watch-parked'
])

const SIGNAL_LIFETIME_MS: Record<'escalation' | 'held-job', number> = {
  escalation: 24 * 60 * 60_000,
  'held-job': 7 * 24 * 60 * 60_000
}

const bindingKey = (item: Pick<ResearchInboxItem, 'id' | 'contentHash'>): string =>
  `${item.id}\0${item.contentHash}`

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class ResearchAttentionService {
  /** When this process first saw an item that carries no time of its own (claims). */
  private readonly firstSeen = new Map<string, string>()
  /** The host's runtime, to place a signal that names only its project. */
  private runtime: ResearchAttentionRuntime | null = null

  constructor(private readonly deps: ResearchAttentionDeps) {}

  bindRuntime(runtime: ResearchAttentionRuntime | null): void {
    this.runtime = runtime
  }

  private worktreeOf(signal: ResearchAttentionSignal): string | null {
    const { project } = signal
    if (signal.worktreeId || !project || !this.runtime) {
      return signal.worktreeId
    }
    const repo = this.runtime
      .listVisibleRepos()
      .find((entry) => isDescendantOrEqual(project, entry.path))
    return repo ? getRepoMainWorktreeId(repo) : null
  }

  /** Every workspace this host shows, or the one named by `id:<worktreeId>`. */
  targets(runtime: ResearchAttentionRuntime, worktree?: string): ResearchInboxTarget[] {
    const repos = runtime.listVisibleRepos()
    if (worktree === undefined) {
      return repos.map((repo) => ({
        worktreeId: getRepoMainWorktreeId(repo),
        projectName: repo.displayName
      }))
    }
    if (!worktree.startsWith('id:')) {
      throw new Error('Name the workspace as id:<worktree id>.')
    }
    const worktreeId = worktree.slice(3)
    const repo = repos.find((entry) => entry.id === getRepoIdFromWorktreeId(worktreeId))
    return [{ worktreeId, projectName: repo?.displayName ?? basename(worktreeId) }]
  }

  /** Everything waiting, dismissed or not. */
  async derive(
    runtime: ResearchAttentionRuntime,
    worktree?: string
  ): Promise<{ items: ResearchInboxItem[]; unreadable: ResearchInboxList['unreadable'] }> {
    const now = this.deps.now()
    const [document, watches] = await Promise.all([
      this.deps.state.read(),
      this.deps.watches().catch(() => [])
    ])
    const desktop = this.deps.desktopAttached(runtime)
    const items: ResearchInboxItem[] = []
    const unreadable: ResearchInboxList['unreadable'] = []
    for (const target of this.targets(runtime, worktree)) {
      const selector = `id:${target.worktreeId}`
      let root: ResearchProjectRoot
      try {
        root = await resolveResearchProjectRoot(runtime, selector)
      } catch (error) {
        if (worktree !== undefined) {
          unreadable.push({ worktreeId: target.worktreeId, reason: reasonOf(error) })
        }
        continue
      }
      const catalog = await readResearchProjectCatalog(root)
      if (catalog.file.status === 'unreadable') {
        unreadable.push({ worktreeId: target.worktreeId, reason: catalog.file.reason })
      }
      items.push(...signalInboxItems(document.signals, target))
      if (catalog.file.status !== 'present') {
        continue
      }
      const records = await researchRecordInboxItems(root, target, this.deps)
      items.push(...records.items)
      const problems = [...records.problems]
      try {
        const project = await researchGraphProject(runtime, { worktree: selector })
        items.push(...(await graphInboxItems(project, target, now)))
        items.push(...watchInboxItems(watches, [root.path, project], target, now))
        items.push(
          ...parkedWatchInboxItems(
            watches,
            [root.path, project],
            target,
            this.deps.chatName ?? (() => null)
          )
        )
        if (desktop === false) {
          items.push(...(await pausedRemoteRunItems(root, target)))
        }
      } catch (error) {
        problems.push(reasonOf(error))
      }
      if (problems.length) {
        unreadable.push({ worktreeId: target.worktreeId, reason: problems.join('; ') })
      }
    }
    const stamped = items.map((item) => {
      if (item.at) {
        return item
      }
      const at = this.firstSeen.get(item.id) ?? now.toISOString()
      this.firstSeen.set(item.id, at)
      return { ...item, at }
    })
    return { items: sortResearchInboxItems(stamped), unreadable }
  }

  /** `researchInbox.list`: what waits, less what the person dismissed as it stands now. */
  async list(runtime: ResearchAttentionRuntime, worktree?: string): Promise<ResearchInboxList> {
    const { items, unreadable } = await this.derive(runtime, worktree)
    const dismissed = new Set((await this.deps.state.read()).dismissed.map(bindingKey))
    return {
      items: items.filter((item) => !dismissed.has(bindingKey(item))),
      unreadable,
      at: this.deps.now().toISOString()
    }
  }

  /** `researchInbox.dismiss` (the RPC checks the person): hidden until the record changes. */
  async dismiss(
    runtime: ResearchAttentionRuntime,
    params: { worktree: string; id: string; expectedHash?: string }
  ): Promise<{ dismissed: boolean }> {
    const { items } = await this.derive(runtime, params.worktree)
    const item = items.find((entry) => entry.id === params.id)
    if (params.expectedHash !== undefined && item?.contentHash !== params.expectedHash) {
      throw new ResearchRecordChangedError('This item')
    }
    if (!item) {
      return { dismissed: false }
    }
    const at = this.deps.now().toISOString()
    await this.deps.state.update((document) => ({
      ...document,
      dismissed: [
        ...document.dismissed.filter((entry) => entry.id !== item.id),
        { id: item.id, contentHash: item.contentHash, at }
      ]
    }))
    return { dismissed: true }
  }

  /**
   * Keeps a signal-only item (an escalation, a held job), or drops it once resolved. A signal for
   * a record-backed kind changes nothing here: the next read derives it from the record.
   */
  async ingest(signal: ResearchAttentionSignal): Promise<void> {
    if (signal.kind !== 'escalation' && signal.kind !== 'held-job') {
      return
    }
    const key = keyOf(signal)
    const worktreeId = this.worktreeOf(signal)
    if (!key || !worktreeId) {
      return
    }
    const kind = signal.kind
    const now = this.deps.now()
    await this.deps.state.update((document) => {
      const others = document.signals.filter(
        (entry) =>
          !(entry.kind === kind && entry.key === key && entry.worktreeId === worktreeId) &&
          now.getTime() - Date.parse(entry.at) < SIGNAL_LIFETIME_MS[entry.kind]
      )
      return {
        ...document,
        signals: signal.resolved
          ? others
          : [
              ...others,
              {
                key,
                kind,
                worktreeId,
                ref: { ...signal.ref },
                title: signal.title,
                at: now.toISOString()
              }
            ]
      }
    })
  }

  /**
   * Runs the desktop carried whose results wait for it, not yet told to their chats; marked as
   * told in the same step (docs/ASTER-MAC-OFF.md D6: "once"). Empty while a desktop is attached.
   */
  async takeUntoldPausedRuns(
    runtime: ResearchAttentionRuntime
  ): Promise<Extract<ResearchInboxItem, { kind: 'remote-run-paused' }>[]> {
    if (this.deps.desktopAttached(runtime) !== false) {
      return []
    }
    const paused: Extract<ResearchInboxItem, { kind: 'remote-run-paused' }>[] = []
    for (const target of this.targets(runtime)) {
      try {
        const root = await resolveResearchProjectRoot(runtime, `id:${target.worktreeId}`)
        for (const item of await pausedRemoteRunItems(root, target)) {
          if (item.kind === 'remote-run-paused') {
            paused.push(item)
          }
        }
      } catch {
        // A workspace that is not a research project, or not on this host, has none.
      }
    }
    const { pushed } = await this.deps.state.read()
    const told = new Set(pushed.map((entry) => entry.key))
    const fresh = paused.filter((item) => !told.has(`note:${bindingKey(item)}`))
    if (fresh.length) {
      const at = this.deps.now().toISOString()
      await this.deps.state.update((document) => ({
        ...document,
        pushed: [
          ...document.pushed,
          ...fresh.map((item) => ({ key: `note:${bindingKey(item)}`, at }))
        ]
      }))
    }
    return fresh
  }

  /**
   * Items of the pushed kinds that were never pushed, marked as pushed in the same step, so a
   * restart or a second pass never pushes one twice. A dismissed item is not pushed.
   */
  async takeUnpushed(runtime: ResearchAttentionRuntime): Promise<ResearchInboxItem[]> {
    const { items } = await this.list(runtime)
    const { pushed } = await this.deps.state.read()
    const sent = new Set(pushed.map((entry) => entry.key))
    const fresh = items.filter(
      (item) => RESEARCH_PUSHED_INBOX_KINDS.has(item.kind) && !sent.has(bindingKey(item))
    )
    if (fresh.length) {
      const at = this.deps.now().toISOString()
      await this.deps.state.update((document) => ({
        ...document,
        pushed: [...document.pushed, ...fresh.map((item) => ({ key: bindingKey(item), at }))]
      }))
    }
    return fresh
  }
}

function keyOf(signal: ResearchAttentionSignal): string | null {
  const value = Reflect.get(signal.ref, signal.kind === 'held-job' ? 'jobId' : 'notice')
  return typeof value === 'string' && value ? value.slice(0, 200) : null
}
