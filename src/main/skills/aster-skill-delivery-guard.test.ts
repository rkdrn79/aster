import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  deliverAsterSkillsToClaudeConfigDir,
  deliverLocalAsterSkills,
  skillDeliveryBlockedByTests
} from './aster-skill-delivery-local'

// The startup paths install Aster's skills into the default home. A test that only reaches
// startup (orcad-push-startup, the duplicate-PTY repair) must never fill the developer's real
// ~/.claude/skills or ~/.agents/skills, so under vitest delivery is off unless a test names a home.
let fakeHome: string
const realHome = process.env.HOME

beforeEach(async () => {
  fakeHome = await mkdtemp(join(tmpdir(), 'aster-skill-guard-'))
  await mkdir(join(fakeHome, '.claude'), { recursive: true })
  await mkdir(join(fakeHome, '.agents'), { recursive: true })
})

afterEach(async () => {
  vi.unstubAllEnvs()
  process.env.HOME = realHome
  await rm(fakeHome, { recursive: true, force: true })
})

describe('skill delivery under vitest', () => {
  it('does nothing when a caller names no home, even though $HOME has agent folders', async () => {
    process.env.HOME = fakeHome
    expect(await deliverLocalAsterSkills({})).toEqual([])
    expect(await deliverAsterSkillsToClaudeConfigDir(join(fakeHome, 'profile'), {})).toEqual([])
    expect(await readdir(join(fakeHome, '.claude'))).toEqual([])
    expect(await readdir(join(fakeHome, '.agents'))).toEqual([])
    expect((await readdir(fakeHome)).sort()).toEqual(['.agents', '.claude'])
  })

  it('installs when a test names its own temporary home', async () => {
    const reports = await deliverLocalAsterSkills({}, fakeHome)
    expect(reports.map((report) => report.kind).sort()).toEqual(['agents', 'claude'])
    expect(reports.every((report) => report.outcome === 'installed')).toBe(true)
    expect((await readdir(join(fakeHome, '.claude', 'skills'))).length).toBeGreaterThan(0)
  })

  it('refuses the account home and the agent folders in it, even when named', () => {
    const real = userInfo().homedir
    expect(skillDeliveryBlockedByTests(undefined)).toBe(true)
    expect(skillDeliveryBlockedByTests(real)).toBe(true)
    expect(skillDeliveryBlockedByTests(fakeHome)).toBe(false)
    expect(
      skillDeliveryBlockedByTests(fakeHome, [
        { kind: 'agents', dir: join(real, '.agents', 'skills') }
      ])
    ).toBe(true)
    expect(
      skillDeliveryBlockedByTests(fakeHome, [
        { kind: 'claude', dir: join(real, '.claude', 'skills') }
      ])
    ).toBe(true)
  })

  it('leaves a real run alone: outside vitest nothing is blocked', () => {
    vi.stubEnv('VITEST', '')
    expect(skillDeliveryBlockedByTests(undefined)).toBe(false)
    expect(skillDeliveryBlockedByTests(userInfo().homedir)).toBe(false)
  })
})
