// Aster's skills on a host reached over SFTP (WSL guests, SSH hosts installed from the desktop):
// the same installer as the desktop's, with real files only (no links into a local app bundle).
import type { SFTPWrapper } from 'ssh2'
import type { AsterSkillGlobalSettings } from '../../shared/aster-skill-catalog'
import {
  isNoEntryError,
  mkdirpRemote,
  readTextFileRemote,
  renameRemote,
  sftpOperation
} from '../agent-hooks/installer-utils-remote'
import {
  deliverAsterSkills,
  type SkillDeliveryFs,
  type SkillDeliveryRoot,
  type SkillEntryKind,
  type SkillRootReport
} from './aster-skill-delivery'
import { loadAsterSkillPayload } from './aster-skill-delivery-local'

const S_IFMT = 0o170000
const S_IFDIR = 0o040000
const S_IFREG = 0o100000
const S_IFLNK = 0o120000

function kindOfMode(mode: number): SkillEntryKind {
  const type = mode & S_IFMT
  return type === S_IFLNK ? 'link' : type === S_IFDIR ? 'dir' : type === S_IFREG ? 'file' : 'other'
}

function parentOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index <= 0 ? '/' : path.slice(0, index)
}

export function createSftpSkillFs(sftp: SFTPWrapper): SkillDeliveryFs {
  const lstatKind = async (path: string): Promise<SkillEntryKind | null> => {
    try {
      const stats = await sftpOperation<{ mode: number }>(`lstat ${path}`, (callback) =>
        sftp.lstat(path, callback)
      )
      return kindOfMode(stats.mode)
    } catch (error) {
      if (isNoEntryError(error)) {
        return null
      }
      throw error
    }
  }
  const list = async (dir: string) => {
    try {
      const entries = await sftpOperation<{ filename: string; attrs: { mode: number } }[]>(
        `readdir ${dir}`,
        (callback) => sftp.readdir(dir, callback)
      )
      return entries
        .filter((entry) => entry.filename !== '.' && entry.filename !== '..')
        .map((entry) => ({ name: entry.filename, kind: kindOfMode(entry.attrs.mode) }))
    } catch (error) {
      if (isNoEntryError(error)) {
        return null
      }
      throw error
    }
  }
  const remove = async (path: string): Promise<void> => {
    const kind = await lstatKind(path)
    if (kind === null) {
      return
    }
    if (kind !== 'dir') {
      await sftpOperation<void>(`unlink ${path}`, (callback) => sftp.unlink(path, callback))
      return
    }
    for (const entry of (await list(path)) ?? []) {
      await remove(`${path}/${entry.name}`)
    }
    await sftpOperation<void>(`rmdir ${path}`, (callback) => sftp.rmdir(path, callback))
  }
  return {
    readText: (path) => readTextFileRemote(sftp, path),
    async writeText(path, content) {
      await mkdirpRemote(sftp, parentOf(path))
      await sftpOperation<void>(`writeFile ${path}`, (callback) =>
        sftp.writeFile(path, content, { encoding: 'utf8', mode: 0o644 }, callback)
      )
    },
    list,
    kind: lstatKind,
    makeDir: (path) => mkdirpRemote(sftp, path),
    rename: (from, to) => renameRemote(sftp, from, to),
    remove
  }
}

/** The roots under a remote home, gated like the local ones: only agents whose folder exists. */
async function remoteRoots(fs: SkillDeliveryFs, home: string): Promise<SkillDeliveryRoot[]> {
  const base = home.replace(/\/+$/, '')
  const roots: SkillDeliveryRoot[] = []
  if ((await fs.kind(`${base}/.claude`)) === 'dir') {
    roots.push({ kind: 'claude', dir: `${base}/.claude/skills` })
  }
  for (const folder of ['.agents', '.codex', '.gemini', '.pi/agent']) {
    if ((await fs.kind(`${base}/${folder}`)) === 'dir') {
      roots.push({ kind: 'agents', dir: `${base}/.agents/skills` })
      break
    }
  }
  return roots
}

/** Installs Aster's skills on the host behind `sftp`. Never throws. */
export async function deliverAsterSkillsRemote(
  sftp: SFTPWrapper,
  remoteHome: string,
  appVersion: string,
  settings?: AsterSkillGlobalSettings | null
): Promise<SkillRootReport[]> {
  try {
    const fs = createSftpSkillFs(sftp)
    const roots = await remoteRoots(fs, remoteHome)
    if (roots.length === 0) {
      return []
    }
    return await deliverAsterSkills(fs, {
      home: remoteHome.replace(/\/+$/, ''),
      roots,
      payload: await loadAsterSkillPayload(settings),
      appVersion
    })
  } catch (error) {
    console.warn('[skills] Aster skill install over SFTP failed:', error)
    return []
  }
}
