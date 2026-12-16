// Drag a figure, plot or picture out of Aster into Finder, Slack, Keynote or a browser tab.
// Electron needs the real file when the drag starts, so main gets a private copy ready while the
// pointer is over the item (cheap for this Mac, read through main's cache for a paired server, or
// bytes the page drew for the open canvas) and the drag begins from its token.
import { useCallback, useLayoutEffect, useRef } from 'react'
import { isWebClientLocation } from '@/lib/web-client-location'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import {
  figureDownloadItems,
  plotDownloadItems,
  type FigureDownloadItem
} from './research-figure-download'
import { projectAbsolutePath, type ProjectFileOwner } from './research-project-files'
import { pairedServerAddress } from './research-project-images'

type DragSource = Parameters<
  NonNullable<Window['api']['mediaPreview']>['prepareDragFile']
>[0]['source']

/**
 * Where main reads a project file from: a paired server, or this Mac. Null for a directly dialed
 * SSH host: main serves no SSH file reads at all (they fail with "Remote connection dropped"), so
 * the page has no bytes to hand over either; a server reached through Aster's runtime is paired.
 */
export function projectDragSource(
  owner: ProjectFileOwner,
  relativePath: string
): DragSource | null {
  const address = pairedServerAddress(owner, relativePath)
  if (address) {
    return {
      kind: 'remote',
      environmentId: address.target.environmentId,
      worktree: address.worktree,
      relativePath: address.relativePath,
      ...(address.expectedEnvironmentPairingRevision === undefined
        ? {}
        : { expectedEnvironmentPairingRevision: address.expectedEnvironmentPairingRevision })
    }
  }
  if (owner.hostId === LOCAL_EXECUTION_HOST_ID) {
    return {
      kind: 'local',
      filePath: projectAbsolutePath(owner, relativePath),
      access: { kind: 'research-workspace', workspacePath: owner.workspacePath }
    }
  }
  return null
}

/** What a figure drags as: its picture first (Keynote, Slack and Preview take it), then the rest. */
export function dragItemOf(items: readonly FigureDownloadItem[]): FigureDownloadItem | null {
  for (const format of ['png', 'svg', 'pdf', 'source'] as const) {
    const found = items.find((item) => item.format === format && item.available)
    if (found) {
      return found
    }
  }
  return null
}

/** The file to drag for a drawn figure or a plot, and the name it lands with. */
export async function figureDragFile(
  owner: ProjectFileOwner,
  subject: { kind: 'figure' | 'plot'; folder: string; slug: string }
): Promise<{ path: string; name: string } | null> {
  const items =
    subject.kind === 'figure'
      ? await figureDownloadItems(owner, subject)
      : await plotDownloadItems(owner, subject)
  const item = dragItemOf(items)
  return item ? { path: item.path, name: item.fileName } : null
}

export type DragOutProps = {
  draggable?: true
  /** Gets the file ready; the open canvas's chip also calls it on pointer down (Option held). */
  onPointerEnter?: (keys: { altKey: boolean }) => void
  onDragStart?: (event: React.DragEvent) => void
}

/** What a drag carries now: `key` names the file (it changes when the file does). */
export type DragPlan = { key: string; prepare: () => Promise<string | null> }

const FRESH_MS = 4 * 60_000
/** Files kept ready per element: the picture and its Option-drag twin, with room for a change. */
const KEPT = 4

/**
 * Props that make an element draggable out of the window. Electron starts a native drag only from
 * a file that already exists, so `plan` (for the modifier keys held now) is got ready while the
 * pointer is over the element, and the drag starts from main's token. Nothing is draggable in the
 * web client, which has no native drag.
 */
export function usePreparedDrag(
  plan: (keys: { altKey: boolean }) => DragPlan | null
): DragOutProps {
  const ready = useRef(new Map<string, { at: number; token: Promise<string | null> }>())
  const settled = useRef(new Map<string, { at: number; token: string }>())
  const planner = useRef(plan)
  useLayoutEffect(() => {
    planner.current = plan
  })
  const enabled = !isWebClientLocation() && Boolean(window.api?.mediaPreview?.startDrag)
  const ensure = useCallback((next: DragPlan): Promise<string | null> => {
    const known = ready.current.get(next.key)
    if (known && Date.now() - known.at < FRESH_MS) {
      return known.token
    }
    const at = Date.now()
    const token = next.prepare().then(
      (value) => {
        if (value) {
          settled.current.set(next.key, { at, token: value })
        }
        return value
      },
      () => null
    )
    ready.current.delete(next.key)
    ready.current.set(next.key, { at, token })
    for (const old of [...ready.current.keys()].slice(0, Math.max(0, ready.current.size - KEPT))) {
      ready.current.delete(old)
      settled.current.delete(old)
    }
    return token
  }, [])
  const warm = useCallback(
    (keys: { altKey: boolean }): void => {
      const next = planner.current(keys)
      if (next) {
        void ensure(next)
      }
    },
    [ensure]
  )
  const onDragStart = useCallback(
    (event: React.DragEvent): void => {
      // Why preventDefault: the page's own drag (an <img> as a data URL) is of no use outside.
      event.preventDefault()
      const next = planner.current({ altKey: event.altKey })
      if (!next) {
        return
      }
      const now = settled.current.get(next.key)
      if (now && Date.now() - now.at < FRESH_MS) {
        window.api.mediaPreview?.startDrag(now.token)
        return
      }
      // Not ready yet (a very quick drag): start it as soon as the copy is there.
      void ensure(next).then((token) => {
        if (token) {
          window.api.mediaPreview?.startDrag(token)
        }
      })
    },
    [ensure]
  )
  if (!enabled) {
    return {}
  }
  return { draggable: true, onPointerEnter: warm, onDragStart }
}

/** Gets one project file ready to drag: main copies this Mac's file or reads a paired server's. */
async function prepareProjectDrag(
  owner: ProjectFileOwner,
  file: { path: string; name: string }
): Promise<string | null> {
  const source = projectDragSource(owner, file.path)
  const prepared = source
    ? await window.api.mediaPreview?.prepareDragFile({ source, suggestedName: file.name })
    : null
  return prepared?.token ?? null
}

/**
 * Drag out a project file. `resolve` names the file (and the name it lands with) once the pointer
 * is over the element; `key` changes when the file does.
 */
export function useDragOut(
  owner: ProjectFileOwner,
  key: string,
  resolve: () => Promise<{ path: string; name: string } | null>
): DragOutProps {
  const resolver = useRef(resolve)
  useLayoutEffect(() => {
    resolver.current = resolve
  })
  return usePreparedDrag(() => ({
    key,
    prepare: async () => {
      const file = await resolver.current()
      return file ? prepareProjectDrag(owner, file) : null
    }
  }))
}
