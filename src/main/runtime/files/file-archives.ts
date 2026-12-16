import { lstat } from 'node:fs/promises'
import { basename } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { RuntimeFileCommandHost } from './file-command-host'
import { requireLocalRuntimeFileRoute, resolveFileExplorerPath } from './file-target'
import { resolveRuntimeAuthorizedPath } from './chat-scratch-file-root'
import {
  planFolderArchive,
  streamFolderArchive,
  type FolderArchivePlan,
  type FolderArchiveProgress
} from './folder-archive-writer'
import {
  FOLDER_ARCHIVE_CHUNK_BYTES,
  FOLDER_ARCHIVE_IDLE_MS,
  FOLDER_ARCHIVE_MAX_SESSIONS,
  folderArchiveRefusalMessage,
  type FolderArchiveChunk,
  type FolderArchiveStart
} from '../../../shared/folder-archive'

// A finished archive is kept briefly so a lost last reply can be asked for again, then freed.
const FOLDER_ARCHIVE_DONE_LINGER_MS = 15_000

type RuntimeFileArchiveHost = Pick<
  RuntimeFileCommandHost,
  'requireStore' | 'resolveRuntimeFileTarget'
>

export type FolderArchiveCancelled = { archiveId: string; cancelled: true }

/**
 * One zip being handed over a chunk at a time. The client asks for the chunk at an offset, so a
 * reply that got lost is asked for again and answered from the copy kept, and a host never reads
 * ahead of a client that has stopped asking.
 */
class FolderArchiveSession {
  private readonly generator: AsyncGenerator<Uint8Array, void, void>
  private pending: Buffer = Buffer.alloc(0)
  private servedEnd = 0
  private last: { offset: number; bytes: Buffer; eof: boolean } | null = null
  private finished = false
  private timer: NodeJS.Timeout | null = null
  private readonly controller = new AbortController()

  constructor(
    readonly id: string,
    private readonly folderName: string,
    private readonly plan: FolderArchivePlan,
    private readonly progress: FolderArchiveProgress,
    rootReal: string,
    includeHeavy: boolean,
    private readonly onExpire: (id: string) => void
  ) {
    this.generator = streamFolderArchive(plan, rootReal, folderName, progress, {
      includeHeavy,
      signal: this.controller.signal
    })
    this.touch()
  }

  private touch(idleMs = FOLDER_ARCHIVE_IDLE_MS): void {
    if (this.timer) {
      clearTimeout(this.timer)
    }
    this.timer = setTimeout(() => this.onExpire(this.id), idleMs)
    this.timer.unref?.()
  }

  async next(offset: number): Promise<FolderArchiveChunk> {
    this.touch()
    if (this.last && offset === this.last.offset) {
      return this.reply(this.last.offset, this.last.bytes, this.last.eof)
    }
    if (offset !== this.servedEnd) {
      throw new Error(folderArchiveRefusalMessage({ kind: 'expired' }))
    }
    const parts: Buffer[] = [this.pending]
    let have = this.pending.length
    while (!this.finished && have < FOLDER_ARCHIVE_CHUNK_BYTES) {
      const step = await this.generator.next()
      if (step.done) {
        this.finished = true
      } else {
        parts.push(Buffer.from(step.value.buffer, step.value.byteOffset, step.value.byteLength))
        have += step.value.byteLength
      }
    }
    this.pending = parts.length === 1 ? parts[0] : Buffer.concat(parts, have)
    const take = Math.min(this.pending.length, FOLDER_ARCHIVE_CHUNK_BYTES)
    const bytes = this.pending.subarray(0, take)
    this.pending = this.pending.subarray(take)
    const eof = this.finished && this.pending.length === 0
    this.last = { offset, bytes, eof }
    this.servedEnd = offset + bytes.length
    if (eof) {
      this.touch(FOLDER_ARCHIVE_DONE_LINGER_MS)
    }
    return this.reply(offset, bytes, eof)
  }

  private reply(offset: number, bytes: Buffer, eof: boolean): FolderArchiveChunk {
    return {
      archiveId: this.id,
      folderName: this.folderName,
      offset,
      contentBase64: bytes.toString('base64'),
      bytesRead: bytes.length,
      eof,
      filesDone: this.progress.filesDone,
      filesTotal: this.plan.entries.length,
      sourceBytesDone: this.progress.sourceBytesDone,
      sourceBytesTotal: this.plan.totalBytes,
      skipped: offset === 0 || eof ? this.plan.skipped : null
    }
  }

  dispose(): void {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.controller.abort()
    void this.generator.return(undefined).catch(() => undefined)
  }
}

export class RuntimeFileArchives {
  private readonly sessions = new Map<string, FolderArchiveSession>()

  constructor(private readonly host: RuntimeFileArchiveHost) {}

  async archiveFolder(
    worktreeSelector: string,
    start: FolderArchiveStart,
    signal?: AbortSignal
  ): Promise<FolderArchiveChunk | FolderArchiveCancelled> {
    if (start.cancel) {
      const id = start.archiveId ?? ''
      this.drop(id)
      return { archiveId: id, cancelled: true }
    }
    if (start.archiveId) {
      const session = this.sessions.get(start.archiveId)
      if (!session) {
        throw new Error(folderArchiveRefusalMessage({ kind: 'expired' }))
      }
      return session.next(start.offset ?? 0)
    }
    if (this.sessions.size >= FOLDER_ARCHIVE_MAX_SESSIONS) {
      throw new Error(folderArchiveRefusalMessage({ kind: 'busy' }))
    }
    const target = await resolveFileExplorerPath(this.host, worktreeSelector, start.relativePath)
    requireLocalRuntimeFileRoute(target)
    const rootReal = await resolveRuntimeAuthorizedPath(target.path, this.host.requireStore())
    if (!(await lstat(rootReal)).isDirectory()) {
      throw new Error(folderArchiveRefusalMessage({ kind: 'not-a-folder' }))
    }
    const includeHeavy = start.includeHeavy === true
    const plan = await planFolderArchive(rootReal, {
      includeHeavy,
      ...(signal ? { signal } : {})
    })
    const progress: FolderArchiveProgress = { filesDone: 0, sourceBytesDone: 0 }
    const id = randomUUID()
    const session = new FolderArchiveSession(
      id,
      basename(rootReal) || 'folder',
      plan,
      progress,
      rootReal,
      includeHeavy,
      (expiredId) => this.drop(expiredId)
    )
    this.sessions.set(id, session)
    try {
      return await session.next(0)
    } catch (error) {
      this.drop(id)
      throw error
    }
  }

  private drop(id: string): void {
    const session = this.sessions.get(id)
    if (session) {
      this.sessions.delete(id)
      session.dispose()
    }
  }
}
