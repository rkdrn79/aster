import { describe, expect, it } from 'vitest'
import { emptyArchiveSkipped } from '../../../../shared/folder-archive'
import {
  folderArchiveRefusalText,
  folderZipFailureText,
  folderZipLeftOutText
} from './file-explorer-folder-zip'

describe('folder zip texts', () => {
  it('says nothing when nothing was left out, and names what was when it was', () => {
    expect(folderZipLeftOutText(emptyArchiveSkipped())).toBeNull()
    expect(
      folderZipLeftOutText({
        folders: ['.git', 'node_modules', 'env', 'x/venv'],
        folderCount: 6,
        links: 1,
        unreadable: 2,
        special: 0
      })
    ).toBe(
      'Left out: .git, node_modules, env and 3 more; 1 link that leaves the folder; 2 files it could not read'
    )
  })

  it('turns a host refusal into a sentence with the sizes in it', () => {
    expect(
      folderArchiveRefusalText(
        { kind: 'too-large', totalBytes: 3 * 1024 ** 3, maxBytes: 2 * 1024 ** 3, atLeast: false },
        'data'
      )
    ).toBe("'data' is 3.00 GB, more than one zip holds (2.00 GB). Zip a smaller folder.")
    expect(
      folderZipFailureText(new Error('folder_archive_too_many_files:60000:50000'), 'data')
    ).toContain('50,000')
    expect(folderZipFailureText(new Error('socket hang up'), 'data')).toBe('socket hang up')
  })
})
