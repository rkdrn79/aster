// Starts the host's figure renderer in orcad (never in the desktop's main process, whose windows
// render previews themselves): the worker and its WASM and fonts ship beside orcad.js, and the
// projects looked after are this host's own repos and worktrees.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  ORCAD_FIGURE_HOST_FONTS_DIR,
  ORCAD_FIGURE_HOST_WASM,
  ORCAD_FIGURE_HOST_WORKER_ENTRY
} from '../../../shared/orcad-artifacts'
import { getRepoExecutionHostId, isLocalExecutionHost } from '../../../shared/execution-host'
import type { Repo } from '../../../shared/repo-types'
import { splitWorktreeIdForFilesystem } from '../../../shared/worktree/id'
import { createFigureHostRenderer } from './figure-host-renderer'
import { HOST_TICK_MS, createFigureHostService } from './figure-host-service'

export type FigureHostStore = {
  getRepos: () => Repo[]
  getAllWorktreeMeta: () => Record<string, unknown>
}

/** This host's own repos and their worktrees (not repos reached over SSH or on another runtime). */
export function hostProjectRoots(store: FigureHostStore): string[] {
  const local = store
    .getRepos()
    .filter((repo) => isLocalExecutionHost(getRepoExecutionHostId(repo)))
  const ids = new Set(local.map((repo) => repo.id))
  const roots = new Set(local.map((repo) => repo.path))
  for (const worktreeId of Object.keys(store.getAllWorktreeMeta())) {
    const parsed = splitWorktreeIdForFilesystem(worktreeId)
    if (parsed && ids.has(parsed.repoId) && parsed.worktreePath) {
      roots.add(parsed.worktreePath)
    }
  }
  return [...roots].filter((root) => existsSync(root))
}

/**
 * Starts looking after this host's figures; returns what stops it, or null when this build ships
 * no renderer (or `ASTER_FIGURE_HOST=0` turns it off).
 */
export function startOrcadFigureHost(
  store: FigureHostStore,
  installRoot: string
): (() => Promise<void>) | null {
  if (process.versions.electron || process.env.ASTER_FIGURE_HOST === '0') {
    return null
  }
  const workerPath = join(installRoot, ORCAD_FIGURE_HOST_WORKER_ENTRY)
  const wasmPath = join(installRoot, ...ORCAD_FIGURE_HOST_WASM.split('/'))
  const fontsDir = join(installRoot, ...ORCAD_FIGURE_HOST_FONTS_DIR.split('/'))
  if (!existsSync(workerPath) || !existsSync(wasmPath) || !existsSync(fontsDir)) {
    console.warn('[figure-host] this build has no figure renderer; previews wait for the desktop')
    return null
  }
  const service = createFigureHostService({
    projectRoots: () => hostProjectRoots(store),
    renderer: createFigureHostRenderer({ workerPath, workerData: { wasmPath, fontsDir } }),
    log: (message) => console.warn(message)
  })
  const timer = setInterval(() => void service.tick(), HOST_TICK_MS)
  timer.unref?.()
  void service.tick()
  return async () => {
    clearInterval(timer)
    await service.stop()
  }
}
