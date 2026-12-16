import { useMemo } from 'react'
import { useAppStore } from '@/store'
import { useRuntimeFileListForWorktree } from '@/components/quick-open-file-list'
import { rankQuickOpenFilesWithHistory } from '@/components/quick-open-history-ranking'
import { useQuickOpenHistory } from '@/lib/quick-open-file-history'
import { findTerminalTabWorktreeId } from './native-chat-file-link'
import { useKnownWorktreeById } from '@/store/selectors'
import { useResearchRecords } from '@/features/research/research-records-store'
import {
  demoteResearchRecordFiles,
  nativeChatResearchMentions,
  type NativeChatResearchMention
} from './native-chat-research-mentions'

const MENTION_FILE_LIMIT = 20
const NO_FILES: readonly string[] = []
const NO_RESEARCH: ReadonlyMap<string, NativeChatResearchMention> = new Map()

export type NativeChatMentionFiles = {
  /** Workspace-relative paths, best match first; the project's Experiments and Runs lead. */
  files: readonly string[]
  /** The entries of `files` that name an Experiment or Run folder, by path. */
  research?: ReadonlyMap<string, NativeChatResearchMention>
  loading: boolean
  failed: boolean
}

/** `query` is null while no `@` token is open. */
export function useNativeChatMentionFiles(args: {
  query: string | null
  terminalTabId: string
  structuredWorktreeId?: string
}): NativeChatMentionFiles {
  const { query, terminalTabId, structuredWorktreeId } = args
  const enabled = query !== null
  // Closed is the common state, so the tab scan only runs while a token is open.
  const worktreeId = useAppStore((state) =>
    enabled
      ? (structuredWorktreeId ?? findTerminalTabWorktreeId(state.tabsByWorktree, terminalTabId))
      : null
  )
  const worktreePath = useKnownWorktreeById(worktreeId)?.path ?? null
  const history = useQuickOpenHistory(worktreeId, worktreePath)
  const list = useRuntimeFileListForWorktree({
    enabled,
    worktreeId,
    query: query ?? '',
    recentPaths: history
  })
  const failed = list.loadError !== null
  // Why only while a token is open: the records document changes as Runs report.
  const records = useResearchRecords((state) => (enabled ? state.document : null))

  return useMemo(() => {
    if (query === null) {
      return { files: NO_FILES, research: NO_RESEARCH, loading: list.loading, failed }
    }
    const research = nativeChatResearchMentions(records, worktreeId, query)
    const researchPaths = new Set(research.map((entry) => entry.path))
    const ranked = rankQuickOpenFilesWithHistory(query, list.files, history)
      .map((item) => item.path)
      .filter((path) => !researchPaths.has(path))
    return {
      files: [...researchPaths, ...demoteResearchRecordFiles(ranked, query)].slice(
        0,
        MENTION_FILE_LIMIT + research.length
      ),
      research: research.length
        ? new Map(research.map((entry) => [entry.path, entry]))
        : NO_RESEARCH,
      loading: list.loading,
      failed
    }
  }, [failed, history, list.files, list.loading, query, records, worktreeId])
}
