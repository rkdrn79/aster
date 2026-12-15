import { describe, expect, it } from 'vitest'
import { getDiskBaselineSignature } from '../../../../shared/disk-baseline-signature'
import { testClaim } from '@/features/research/chat-cards/research-chat-card.test-support'
import { claimManuscriptPath, updateClaimTextOnHost } from './phone-inbox-claim-update'
import { createFixtureHosts, FixtureRpcError } from './phone-inbox-fixtures'

const PAPER = [
  '\\section{Results}',
  'We compare ranks.',
  'LoRA rank 16 reaches 83.0\\% accuracy.',
  'Rank 8 follows.'
]
// The claim sits on line 12 in the fixture; pad the file so line 12 is the sentence.
const SOURCE = [
  ...Array.from({ length: 11 }, (_, i) => `% line ${i + 1}`),
  PAPER[2],
  PAPER[3]
].join('\n')

function paramsOf(params: unknown): Record<string, unknown> {
  return typeof params === 'object' && params !== null
    ? Object.fromEntries(Object.entries(params))
    : {}
}

function host(handlers: Record<string, (params: Record<string, unknown>) => unknown>) {
  return createFixtureHosts({
    vega: {
      name: 'VEGA',
      handler: (method, params) => {
        const handle = handlers[method]
        if (!handle) {
          throw new FixtureRpcError('method_not_found')
        }
        return handle(paramsOf(params))
      }
    }
  })
}

const input = (api: ReturnType<typeof host>, claim = testClaim()) => ({
  api,
  hostId: 'vega',
  worktreeId: 'repo-1::/work/lora',
  claim
})

describe('the paper path of a claim', () => {
  it('accepts a project-relative .tex file and drops a leading ./', () => {
    expect(claimManuscriptPath('paper/main.tex')).toBe('paper/main.tex')
    expect(claimManuscriptPath('./paper/main.tex')).toBe('paper/main.tex')
    expect(claimManuscriptPath('  Paper/Main.TEX ')).toBe('Paper/Main.TEX')
  })

  it('refuses anything outside the workspace or not a .tex file', () => {
    for (const file of [
      '/etc/passwd.tex',
      '../outside/main.tex',
      'a/../../b.tex',
      'C:\\paper\\main.tex',
      'paper\\main.tex',
      'paper/main.pdf',
      ''
    ]) {
      expect(claimManuscriptPath(file)).toBeNull()
    }
  })
})

describe('writing the Run value into the paper on the server', () => {
  it('reads the file, then writes one changed line only if the file is unchanged', async () => {
    const api = host({
      'files.readPreview': () => ({ content: SOURCE, isBinary: false }),
      'files.writeIfUnchanged': () => ({ ok: true })
    })
    expect(await updateClaimTextOnHost(input(api))).toEqual({ ok: true })
    expect(api.calls.map((call) => call.method)).toEqual([
      'files.readPreview',
      'files.writeIfUnchanged'
    ])
    expect(api.calls[0].params).toEqual({
      worktree: 'id:repo-1::/work/lora',
      relativePath: 'paper/main.tex'
    })
    expect(api.calls[1].params).toEqual({
      worktree: 'id:repo-1::/work/lora',
      relativePath: 'paper/main.tex',
      content: SOURCE.replace('83.0\\%', '84.1\\%'),
      diskPrecondition: { expectedSignature: getDiskBaselineSignature(SOURCE) }
    })
    expect(api.calls.every((call) => call.hostId === 'vega')).toBe(true)
  })

  it('says so when the claim has no Run value to write', async () => {
    const api = host({})
    const claim = testClaim({ status: 'verified' })
    expect(await updateClaimTextOnHost(input(api, claim))).toEqual({
      ok: false,
      message: 'This claim has no Run value to write into the paper.'
    })
    expect(api.calls).toHaveLength(0)
  })

  it('refuses a file outside the workspace without reading it', async () => {
    const api = host({})
    const claim = testClaim({ location: { file: '../secret.tex', line: 12 } })
    expect(await updateClaimTextOnHost(input(api, claim))).toEqual({
      ok: false,
      message: 'Choose a .tex file inside the project workspace.'
    })
    expect(api.calls).toHaveLength(0)
  })

  it('does not write when the line no longer states the number', async () => {
    const edited = SOURCE.replace('83.0\\%', 'higher')
    const api = host({ 'files.readPreview': () => ({ content: edited, isBinary: false }) })
    expect(await updateClaimTextOnHost(input(api))).toEqual({
      ok: false,
      message: 'Line 12 of paper/main.tex no longer states this number. Open it to edit by hand.'
    })
    expect(api.calls.map((call) => call.method)).toEqual(['files.readPreview'])
  })

  it('tells the person the file changed when the server refuses the guarded write', async () => {
    const api = host({
      'files.readPreview': () => ({ content: SOURCE, isBinary: false }),
      'files.writeIfUnchanged': () => ({ ok: false, diskConflict: 'changed' })
    })
    expect(await updateClaimTextOnHost(input(api))).toEqual({
      ok: false,
      message: 'paper/main.tex changed while updating. Re-check and try again.'
    })
  })

  it('refuses a file too large to read here, and one that is not text', async () => {
    const large = host({
      'files.readPreview': () => {
        throw new Error('file_too_large')
      }
    })
    expect((await updateClaimTextOnHost(input(large))).ok).toBe(false)
    expect(large.calls).toHaveLength(1)
    const binary = host({ 'files.readPreview': () => ({ content: '', isBinary: true }) })
    expect(await updateClaimTextOnHost(input(binary))).toMatchObject({ ok: false })
  })

  it('reports a server that does not answer instead of throwing from the read', async () => {
    const api = host({ 'files.readPreview': () => ({ content: SOURCE, isBinary: false }) })
    api.setOffline('vega', true)
    await expect(updateClaimTextOnHost(input(api))).rejects.toMatchObject({
      code: 'host_unreachable'
    })
  })

  it('reports a write the server refused with its own words', async () => {
    const api = host({
      'files.readPreview': () => ({ content: SOURCE, isBinary: false }),
      'files.writeIfUnchanged': () => {
        throw new FixtureRpcError('forbidden', 'Not allowed')
      }
    })
    expect(await updateClaimTextOnHost(input(api))).toEqual({ ok: false, message: 'Not allowed' })
  })
})
