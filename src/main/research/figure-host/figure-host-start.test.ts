// Why: the host draws previews only for the projects it owns. A repo reached over SSH or on
// another runtime is that other host's project, and its own orcad draws it.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { Repo } from '../../../shared/repo-types'
import { composeWorktreeId } from '../../../shared/worktree/id'
import { hostProjectRoots } from './figure-host-start'

let root = ''

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'figure-host-start-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function repo(fields: Pick<Repo, 'id' | 'path' | 'connectionId' | 'executionHostId'>): Repo {
  return { displayName: fields.id, badgeColor: '', addedAt: 0, ...fields }
}

it('draws for local repos and their worktrees, and leaves SSH and other-runtime repos alone', () => {
  const [local, implicit, ssh, runtime, worktree] = [
    'local',
    'implicit',
    'ssh',
    'runtime',
    'wt'
  ].map((name) => join(root, name))
  for (const folder of [local, implicit, ssh, runtime, worktree]) {
    mkdirSync(folder ?? '', { recursive: true })
  }
  const roots = hostProjectRoots({
    getRepos: () => [
      repo({ id: 'a', path: local ?? '', connectionId: null, executionHostId: 'local' }),
      repo({ id: 'b', path: implicit ?? '', connectionId: null, executionHostId: null }),
      repo({ id: 'c', path: ssh ?? '', connectionId: 'ssh-target-1', executionHostId: null }),
      repo({
        id: 'd',
        path: runtime ?? '',
        connectionId: null,
        executionHostId: 'runtime:other-server'
      })
    ],
    getAllWorktreeMeta: () => ({ [composeWorktreeId('a', worktree ?? '')]: {} })
  })
  expect(roots.toSorted()).toEqual([local, implicit, worktree].toSorted())
})
