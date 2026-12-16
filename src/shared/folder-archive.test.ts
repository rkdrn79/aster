import { describe, expect, it } from 'vitest'
import {
  archiveStoresRaw,
  folderArchiveFileName,
  folderArchiveRefusalMessage,
  isHeavyArchiveFolderName,
  isVirtualenvArchiveFolder,
  parseFolderArchiveRefusal,
  type FolderArchiveRefusal
} from './folder-archive'

describe('folder archive rules', () => {
  it('leaves out version history, installed packages and virtualenvs, nothing else', () => {
    expect(['.git', 'node_modules', '.venv', 'venv'].every(isHeavyArchiveFolderName)).toBe(true)
    expect(['src', 'data', '.github', 'env'].some(isHeavyArchiveFolderName)).toBe(false)
    expect(isVirtualenvArchiveFolder(['bin', 'lib', 'pyvenv.cfg'])).toBe(true)
    expect(isVirtualenvArchiveFolder(['bin', 'lib'])).toBe(false)
  })

  it('stores already compressed files raw', () => {
    expect(archiveStoresRaw('figures/fig1.PNG')).toBe(true)
    expect(archiveStoresRaw('weights/model.safetensors')).toBe(true)
    expect(archiveStoresRaw('src/model.py')).toBe(false)
  })

  it('round-trips every refusal through its message', () => {
    const refusals: FolderArchiveRefusal[] = [
      { kind: 'too-large', totalBytes: 3_000_000_000, maxBytes: 2_147_483_648, atLeast: true },
      { kind: 'too-large', totalBytes: 10, maxBytes: 5, atLeast: false },
      { kind: 'too-many-files', count: 60_000, maxEntries: 50_000 },
      { kind: 'expired' },
      { kind: 'busy' },
      { kind: 'not-a-folder' }
    ]
    for (const refusal of refusals) {
      expect(parseFolderArchiveRefusal(folderArchiveRefusalMessage(refusal))).toEqual(refusal)
    }
    expect(parseFolderArchiveRefusal('ENOENT: no such file')).toBeNull()
  })

  it('names the file after the folder, without characters a save dialog rejects', () => {
    expect(folderArchiveFileName('my-project', false)).toBe('my-project.zip')
    expect(folderArchiveFileName('my-project', true)).toBe('my-project-full.zip')
    expect(folderArchiveFileName('a/b:c', false)).toBe('a-b-c.zip')
    expect(folderArchiveFileName('', false)).toBe('folder.zip')
  })
})
