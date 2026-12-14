import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./runtime-client', async () => {
  const { RuntimeClientError, RuntimeRpcFailureError } = await import('./runtime/types.js')
  class RuntimeClient {
    constructor() {
      throw new Error('skills get constructed a RuntimeClient')
    }
  }
  return {
    RuntimeClient,
    RuntimeClientError,
    RuntimeRpcFailureError,
    serveOrcaApp: vi.fn(),
    getDefaultUserDataPath: vi.fn(() => '/tmp/orca-user-data')
  }
})

import { main } from './index'

function stdoutText(spy: ReturnType<typeof vi.spyOn>): string {
  return spy.mock.calls.map((call) => String(call[0])).join('')
}

async function run(...argv: string[]): Promise<string> {
  const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  stdoutSpy.mockClear()
  await main(['skills', 'get', ...argv], '/tmp/repo')
  return stdoutText(stdoutSpy)
}

async function runInstall(...argv: string[]): Promise<string> {
  const stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  stdoutSpy.mockClear()
  await main(['skills', 'install', ...argv], '/tmp/repo')
  return stdoutText(stdoutSpy)
}

describe('skills get with the split research skills', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    process.exitCode = undefined
  })

  it('prints the figures skill whole and a reference on its own', async () => {
    const skill = await run('aster-figures')
    expect(skill).toContain('references/data-figures.md')
    expect(skill).not.toContain('## Contents')
    const references = await run('aster-figures', '--references')
    expect(references.split('\n').filter(Boolean)).toHaveLength(34)
    expect(await run('aster-figures', '--reference', 'data-figures')).toContain('# Data figures')
  })

  it('still answers the retired track topic for an older prompt', async () => {
    const figures = await run('aster-research-track', '--section', 'Figures')
    expect(figures).toContain(
      '[aster-research-track was split; this is `aster skills get aster-figures`]'
    )
    expect(figures).toContain('# Figures')
    expect(await run('aster-research-track', '--section', 'Data figures')).toContain(
      '# Data figures'
    )
    expect(await run('aster-research-track', '--section', 'Experiment design')).toContain(
      'Reviewer pre-mortem'
    )
    expect(await run('aster-research-track', '--section', 'Rebuttal')).toContain('# Rebuttal')
    expect(await run('aster-research-track', '--section', 'Writing')).toContain('# Writing')
  })

  it('maps the retired topic in --json and without a section', async () => {
    const json = JSON.parse(
      await run('aster-research-track', '--section', 'Data figures', '--json')
    )
    expect(json).toMatchObject({
      name: 'aster-research-track',
      retired: true,
      redirectedTo: { guide: 'aster-figures', reference: 'data-figures' }
    })
    const map = await run('aster-research-track')
    expect(map).toContain('aster skills get aster-core')
    expect(map).toContain('Data figures')
  })

  it('installs the split skills for the retired track name', async () => {
    const json = JSON.parse(
      await runInstall(
        '--skill',
        'aster-research-track',
        '--agent',
        'universal',
        '--dry-run',
        '--json'
      )
    )
    expect(json.skills).toEqual([
      'aster-core',
      'aster-experiment-design',
      'aster-figures',
      'aster-rebuttal',
      'aster-runs',
      'aster-writing'
    ])
  })
})
