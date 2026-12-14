import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  readClaudeVersionFromInstall,
  resolveClaudeCliVersion
} from './claude-cli-version-resolution'

let root = ''

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aster-claude-install-'))
})

afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function file(path: string, content = ''): string {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
  return path
}

describe.skipIf(process.platform === 'win32')('readClaudeVersionFromInstall', () => {
  it('reads the native installer layout this Mac has (~/.local/bin/claude -> versions/<version>)', async () => {
    const binary = file(join(root, '.local', 'share', 'claude', 'versions', '2.1.309'))
    mkdirSync(join(root, '.local', 'bin'), { recursive: true })
    symlinkSync(binary, join(root, '.local', 'bin', 'claude'))

    expect(await readClaudeVersionFromInstall(join(root, '.local', 'bin', 'claude'))).toBe(
      '2.1.309'
    )
  })

  it('reads a Homebrew cask folder', async () => {
    const binary = file(join(root, 'Caskroom', 'claude-code', '2.1.290', 'claude'))
    mkdirSync(join(root, 'bin'))
    symlinkSync(binary, join(root, 'bin', 'claude'))

    expect(await readClaudeVersionFromInstall(join(root, 'bin', 'claude'))).toBe('2.1.290')
  })

  it('reads the npm package manifest beside a linked cli.js', async () => {
    const pkg = join(root, 'lib', 'node_modules', '@anthropic-ai', 'claude-code')
    file(
      join(pkg, 'package.json'),
      JSON.stringify({ name: '@anthropic-ai/claude-code', version: '2.1.300' })
    )
    const cli = file(join(pkg, 'cli.js'))
    mkdirSync(join(root, 'bin'))
    symlinkSync(cli, join(root, 'bin', 'claude'))

    expect(await readClaudeVersionFromInstall(join(root, 'bin', 'claude'))).toBe('2.1.300')
  })

  it('ignores a package manifest that is not Claude Code', async () => {
    file(
      join(root, 'bin', 'package.json'),
      JSON.stringify({ name: 'left-pad', version: '2.1.300' })
    )
    const binary = file(join(root, 'bin', 'claude'))

    expect(await readClaudeVersionFromInstall(binary)).toBeNull()
  })

  it('is null for a missing file and for a layout that names no version', async () => {
    expect(await readClaudeVersionFromInstall(join(root, 'nope'))).toBeNull()
    expect(await readClaudeVersionFromInstall(file(join(root, 'opt', 'claude')))).toBeNull()
  })
})

describe('resolveClaudeCliVersion', () => {
  it('prefers what the CLI says about itself', async () => {
    const probe = vi.fn(async () => '2.1.311')
    const readFromInstall = vi.fn(async () => '2.1.309')

    expect(await resolveClaudeCliVersion('/c/claude', { probe, readFromInstall })).toBe('2.1.311')
    expect(readFromInstall).not.toHaveBeenCalled()
  })

  it('falls back to the install layout when the run times out or fails', async () => {
    const probe = vi.fn(async () => null)
    const readFromInstall = vi.fn(async () => '2.1.309')

    expect(
      await resolveClaudeCliVersion('/c/claude', { probe, readFromInstall, timeoutMs: 20_000 })
    ).toBe('2.1.309')
    expect(probe).toHaveBeenCalledWith('/c/claude', undefined, 20_000)
  })

  it('is null only when neither source knows', async () => {
    expect(
      await resolveClaudeCliVersion('/c/claude', {
        probe: async () => null,
        readFromInstall: async () => null
      })
    ).toBeNull()
  })
})
