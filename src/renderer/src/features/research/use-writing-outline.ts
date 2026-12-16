import { useEffect, useMemo, useState } from 'react'
import { useAppStore } from '@/store'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { parseTexOutline, type TexOutline } from './research-writing-outline'
import { readManuscriptSource, type ManuscriptFile } from './research-writing-source'

const PARSE_DELAY_MS = 350

export type WritingOutlineState = {
  /** The text the outline was read from: the editor's unsaved text, else the file on disk. */
  source: string | null
  outline: TexOutline | null
  loading: boolean
  error: string | null
}

/**
 * The outline and word count of the TeX file in the editor. It follows the editor's unsaved text
 * (after a short pause in typing) and re-reads the file when it changes on disk.
 */
export function useWritingOutline(
  experiment: Pick<ExperimentRecord, 'hostId' | 'workspaceId' | 'workspacePath'>,
  file: ManuscriptFile | null,
  fileId: string | null,
  enabled: boolean
): WritingOutlineState {
  const { hostId, workspaceId, workspacePath } = experiment
  const draft = useAppStore((state) => (fileId ? state.editorDrafts[fileId] : undefined))
  const diskSignature = useAppStore((state) =>
    fileId
      ? state.openFiles.find((candidate) => candidate.id === fileId)?.lastKnownDiskSignature
      : undefined
  )
  const [disk, setDisk] = useState<{ path: string; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const path = file?.absolutePath ?? null
  useEffect(() => {
    if (!enabled || !file || !path) {
      return
    }
    let live = true
    setError(null)
    readManuscriptSource({ hostId, workspaceId, workspacePath }, file).then(
      (read) => {
        if (live) {
          setDisk({ path, text: read.text })
        }
      },
      (cause: unknown) => {
        if (live) {
          setError(String(cause))
        }
      }
    )
    return () => {
      live = false
    }
    // The signature changes when the file is saved or rewritten, which is when to read again.
  }, [enabled, file, path, hostId, workspaceId, workspacePath, diskSignature])
  const rawSource = draft ?? (disk && disk.path === path ? disk.text : null)
  const [source, setSource] = useState<string | null>(rawSource)
  useEffect(() => {
    const timer = window.setTimeout(
      () => setSource(rawSource),
      source === null ? 0 : PARSE_DELAY_MS
    )
    return () => window.clearTimeout(timer)
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the delay only applies once a first text arrived.
  }, [rawSource])
  const outline = useMemo(
    () => (enabled && source !== null ? parseTexOutline(source) : null),
    [enabled, source]
  )
  return { source, outline, loading: enabled && source === null && !error, error }
}
