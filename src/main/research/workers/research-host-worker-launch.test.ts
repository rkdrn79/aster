import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { createGraphAgentLauncher } from '../graph/research-graph-agent-launcher'

// The host's worker launcher: the graph's agent launcher generalized (docs/ASTER-MAC-OFF.md D2).
// Everything it reaches for the chat (the structured host, the model chain) is faked; what is
// pinned is how a worker is started: in the background, on the O3 model route with its chain
// registered, under the job's skill call, and on the other provider when one cannot start.

const created = vi.fn()
const sent = vi.fn()
const registered = vi.fn()
const route = vi.fn()

vi.mock('../../runtime/rpc/methods/structured-agent-session-create', () => ({
  createStructuredAgentSessionForWorktree: (input: unknown) => created(input)
}))
vi.mock('../../runtime/rpc/methods/agent-launch-structured-prompt', () => ({
  commitStructuredAgentSessionLaunchPrompt: (input: unknown) => sent(input)
}))
vi.mock('../../runtime/structured-model-fallback-install', () => ({
  registerModelRoute: (...args: unknown[]) => registered(...args)
}))
vi.mock('../../native-chat/agent-session-wire/structured-agent-session-registry', () => ({
  getStructuredAgentSessionHost: () => ({ readStatusSummary: () => null })
}))
vi.mock('../../../research-harness/research-model-chains-file.mjs', () => ({
  resolveProjectModelRoute: (...args: unknown[]) => route(...args)
}))

const {
  createHostWorkerLauncher,
  launchHostWorkerWithFallback,
  reviewerProviderOnHost,
  hostWorkerAgent
} = await import('./research-host-worker-launch')

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the launcher reaches only the runtime methods stubbed here.
const runtime = {
  resolveRuntimeFileTarget: async (selector: string) => {
    if (selector !== 'path:/home/me/proj') {
      throw new Error('not found')
    }
    return { worktree: { id: 'wt-1' } }
  },
  ensureStructuredAgentSessionHost: async () => undefined
} as unknown as OrcaRuntimeService

function launcher() {
  return createHostWorkerLauncher({ runtime: () => runtime, userChains: () => undefined })
}

const input = {
  project: '/home/me/proj',
  origin: 'research-worker:art-director',
  category: 'figures' as const,
  provider: 'codex' as const,
  prompt: (provider: string) => `Be the art director (${provider}).`
}

beforeEach(() => {
  created.mockReset()
  sent.mockReset()
  registered.mockReset()
  route.mockReset()
  created.mockResolvedValue({ ok: true, value: { sessionId: 'session-9', fence: 3 } })
  sent.mockResolvedValue('message-1')
  registered.mockResolvedValue(undefined)
  route.mockResolvedValue({
    exhausted: false,
    model: 'gpt-6-astra',
    effort: null,
    attempt: 0,
    entries: [{ model: 'gpt-6-astra' }, { model: 'gpt-5.5' }]
  })
})

describe('a worker the host starts', () => {
  it('starts a background chat in the project’s workspace on the model its kind of work gets', async () => {
    const result = await launcher().launch({ ...input, skill: 'aster-figures' })

    expect(result).toEqual({
      ok: true,
      sessionId: 'session-9',
      agent: 'codex',
      model: 'gpt-6-astra'
    })
    expect(route).toHaveBeenCalledWith('/home/me/proj', {
      category: 'figures',
      provider: 'codex',
      attempt: 0,
      userChains: undefined
    })
    const [start] = created.mock.calls[0] ?? []
    expect(start).toMatchObject({
      worktree: 'id:wt-1',
      agent: 'codex',
      activate: false,
      caller: { callerKey: 'trusted-local:research-worker:art-director' }
    })
    // The chain rides with the chat, so a refused model moves down it on its own.
    expect(registered).toHaveBeenCalledWith(expect.anything(), 'session-9', {
      category: 'figures',
      provider: 'codex',
      chain: [{ model: 'gpt-6-astra' }, { model: 'gpt-5.5' }],
      index: 0
    })
  })

  it('opens the prompt with the job’s skill call for the provider that starts', async () => {
    await launcher().launch({ ...input, provider: 'codex', skill: 'aster-figures' })
    expect(sent.mock.calls[0]?.[0]).toMatchObject({
      sessionId: 'session-9',
      fence: 3,
      text: expect.stringMatching(/^\$aster-figures\b[\s\S]*Be the art director \(codex\)\./)
    })
    await launcher().launch({ ...input, provider: 'claude', skill: 'aster-figures' })
    expect(sent.mock.calls[1]?.[0].text).toMatch(/^\/aster-figures\b[\s\S]*\(claude\)/)
  })

  it('sends the prompt as written when the job has no skill', async () => {
    await launcher().launch(input)
    expect(sent.mock.calls[0]?.[0].text).toBe('Be the art director (codex).')
  })

  it('uses the chat id the graph chose, and the graph’s launch identity', async () => {
    const graph = createGraphAgentLauncher({ runtime: () => runtime, userChains: () => undefined })
    const result = await graph.launchAgent({
      project: '/home/me/proj',
      graphId: 'sweep',
      nodeId: 'train',
      sessionId: 'chosen-id',
      category: 'orchestrate',
      provider: 'claude',
      routeAttempt: 1,
      label: 'Train',
      prompt: () => 'Run the node.'
    })
    expect(result).toMatchObject({ ok: true, sessionId: 'session-9' })
    expect(route).toHaveBeenCalledWith(
      '/home/me/proj',
      expect.objectContaining({ category: 'orchestrate', attempt: 1 })
    )
    expect(created.mock.calls[0]?.[0]).toMatchObject({
      envelope: { sessionId: 'chosen-id' },
      caller: { callerKey: 'trusted-local:research-graph:sweep' }
    })
    // A graph node's prompt is not wrapped in a skill call.
    expect(sent.mock.calls[0]?.[0].text).toBe('Run the node.')
  })

  it('says a used-up chain is the provider’s trouble, and a refused chat too', async () => {
    route.mockResolvedValueOnce({ exhausted: true, model: null, entries: [], attempt: 3 })
    expect(await launcher().launch(input)).toEqual({
      ok: false,
      reason: 'the codex chain for figures is used up',
      providerError: true
    })
    created.mockResolvedValueOnce({ ok: false, refusal: { message: 'codex is not signed in' } })
    expect(await launcher().launch(input)).toEqual({
      ok: false,
      reason: 'codex is not signed in',
      providerError: true
    })
  })

  it('says a chat that did not take its task is not the provider’s trouble', async () => {
    sent.mockResolvedValueOnce(null)
    expect(await launcher().launch(input)).toMatchObject({ ok: false, providerError: false })
  })

  it('fails with a reason when the host runtime is not ready or holds no workspace for the project', async () => {
    const notReady = createHostWorkerLauncher({ runtime: () => null, userChains: () => undefined })
    expect(await notReady.launch(input)).toMatchObject({ ok: false, providerError: false })
    await expect(launcher().launch({ ...input, project: '/elsewhere' })).rejects.toThrow(
      /no Aster workspace holds/
    )
  })
})

describe('falling back to the other provider', () => {
  const failing = { ok: false as const, reason: 'claude is not installed', providerError: true }
  const started = { ok: true as const, sessionId: 's', agent: 'codex' as const, model: null }

  it('tries the other provider once when the first cannot start a chat', async () => {
    const launch = vi.fn().mockResolvedValueOnce(failing).mockResolvedValueOnce(started)
    const { provider: _drop, ...rest } = input
    expect(await launchHostWorkerWithFallback({ launch }, 'claude', rest)).toEqual(started)
    expect(launch.mock.calls.map((call) => call[0].provider)).toEqual(['claude', 'codex'])
  })

  it('does not retry a failure that is not the provider’s', async () => {
    const launch = vi.fn().mockResolvedValue({
      ok: false,
      reason: 'the worker chat did not take its task',
      providerError: false
    })
    const { provider: _drop, ...rest } = input
    await launchHostWorkerWithFallback({ launch }, 'claude', rest)
    expect(launch).toHaveBeenCalledTimes(1)
  })

  it('reports both providers when neither starts', async () => {
    const launch = vi
      .fn()
      .mockResolvedValueOnce(failing)
      .mockResolvedValueOnce({ ok: false, reason: 'codex is signed out', providerError: true })
    const { provider: _drop, ...rest } = input
    expect(await launchHostWorkerWithFallback({ launch }, 'claude', rest)).toEqual({
      ok: false,
      reason: 'claude is not installed; codex: codex is signed out',
      providerError: true
    })
  })
})

describe('which provider a reviewer starts on', () => {
  const both = { claude: 'signed-in', codex: 'signed-in' } as const

  it('picks the other provider than the author’s when it is on and signed in', () => {
    expect(reviewerProviderOnHost('claude', { signIns: both })).toEqual({
      provider: 'codex',
      differs: true
    })
    expect(reviewerProviderOnHost('codex', { signIns: both })).toEqual({
      provider: 'claude',
      differs: true
    })
  })

  it('keeps the author’s provider when the other is signed out, switched off or unknown to be fine', () => {
    expect(
      reviewerProviderOnHost('claude', { signIns: { claude: 'signed-in', codex: 'signed-out' } })
    ).toEqual({ provider: 'claude', differs: false })
    expect(reviewerProviderOnHost('claude', { signIns: both, disabledAgents: ['codex'] })).toEqual({
      provider: 'claude',
      differs: false
    })
    // Unknown is not a no: only a clear "signed out" takes a provider out.
    expect(
      reviewerProviderOnHost('claude', { signIns: { claude: 'signed-in', codex: 'unknown' } })
    ).toMatchObject({ provider: 'codex', differs: true })
  })

  it('falls back to the author’s provider when neither is usable, and runs on Claude or Codex only', () => {
    expect(
      reviewerProviderOnHost('codex', { signIns: { claude: 'signed-out', codex: 'signed-out' } })
    ).toEqual({ provider: 'codex', differs: false })
    expect(hostWorkerAgent('codex')).toBe('codex')
    expect(hostWorkerAgent('gemini')).toBe('claude')
    expect(hostWorkerAgent(undefined)).toBe('claude')
  })
})
