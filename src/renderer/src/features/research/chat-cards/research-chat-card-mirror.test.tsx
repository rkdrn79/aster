// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/store'
import type { PublicKnownRuntimeEnvironment } from '../../../../../shared/runtime-environments'
import type { ResearchMirrorRequest } from '../../../../../shared/research/research-mirror'
import { ResearchChatMirrorCard } from './research-chat-card-mirror'
import { AT, TEST_CHAT, testExperiment, testProposal } from './research-chat-card.test-support'
import { testMirrorRequest } from './research-chat-card-mirror.test-support'

const rpc = vi.hoisted(() => ({
  callRuntimeRpc: vi.fn<(target: unknown, method: string, params?: unknown) => Promise<unknown>>()
}))
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: rpc.callRuntimeRpc }))
const delivery = vi.hoisted(() => ({ deliverProposalDecision: vi.fn() }))
vi.mock('../research-proposal-delivery', () => ({
  deliverProposalDecision: delivery.deliverProposalDecision,
  sendApprovedProposalToExperimentChat: vi.fn()
}))

const api = { researchProposals: { decide: vi.fn() } }
const ALPHA_CHAT = { ...TEST_CHAT, hostId: 'runtime:env-alpha' }

function environment(id: string, name: string): PublicKnownRuntimeEnvironment {
  return {
    id,
    name,
    createdAt: 0,
    updatedAt: 0,
    lastUsedAt: null,
    runtimeId: null,
    endpoints: [{ id: 'e', kind: 'websocket' as const, label: name, endpoint: 'ws://127.0.0.1:1' }],
    preferredEndpointId: 'e'
  }
}

const experiment = testExperiment()
function mirrorCard(overrides: Partial<ResearchMirrorRequest> = {}) {
  const request = testMirrorRequest(overrides)
  return {
    id: 'mirror:e:p-1',
    kind: 'mirror' as const,
    at: AT,
    data: { proposal: testProposal({ mirror: request }), experiment, request }
  }
}

const ADMITTED = {
  mirror: {
    id: 'mir_AAAAAAAAAAAA',
    createdAt: '2026-12-14T09:00:00.000Z',
    role: 'target',
    project: { name: 'lora', homePath: '/home/me/lora' },
    home: { label: 'ALPHA' },
    target: { label: 'Beta' },
    base: '/scratch/me',
    datasets: {},
    env: {},
    maxGpus: 4,
    maxHours: null
  },
  connection: { endpoint: 'wss://relay.example/b', hostPublicKeyB64: 'a2V5', deviceToken: 'tok' }
}

beforeEach(() => {
  vi.clearAllMocks()
  Reflect.set(window, 'api', api)
  delivery.deliverProposalDecision.mockResolvedValue({ state: 'sent', to: 'Claude Code' })
  useAppStore.setState({
    runtimeEnvironments: [environment('env-alpha', 'ALPHA'), environment('env-beta', 'Beta')],
    sshTargetLabels: new Map()
  })
})
afterEach(cleanup)

function click(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }))
}

describe('mirror card', () => {
  it('asks once, says what the server will accept, and that a Run waits', () => {
    render(<ResearchChatMirrorCard card={mirrorCard()} chat={ALPHA_CHAT} decided={vi.fn()} />)
    expect(screen.getByText('Mirror registration')).toBeInTheDocument()
    expect(screen.getByText('Let “lora” on ALPHA send Runs to Beta?')).toBeInTheDocument()
    expect(
      screen.getByText(
        "Approve once. Beta then accepts only this project's Runs, only inside the folder below, through your own relay, also while this computer is off."
      )
    ).toBeInTheDocument()
    expect(screen.getByText('A Run waits for this.')).toBeInTheDocument()
    expect(screen.getByLabelText('Folder on Beta')).toHaveValue('/data/me/aster')
    expect(screen.getByText('/data/shared/cifar10')).toBeInTheDocument()
    expect(screen.getByText('conda lora')).toBeInTheDocument()
  })

  it('falls back to the chat’s server name, then to “this server”, and says when the desktop carried it', () => {
    const { unmount } = render(
      <ResearchChatMirrorCard
        card={mirrorCard({ home: null, need: 'optional' })}
        chat={ALPHA_CHAT}
        decided={vi.fn()}
      />
    )
    expect(screen.getByText('Let “lora” on ALPHA send Runs to Beta?')).toBeInTheDocument()
    expect(screen.getByText('This time the desktop carried the Run.')).toBeInTheDocument()
    unmount()
    render(
      <ResearchChatMirrorCard
        card={mirrorCard({ home: null })}
        chat={{ ...TEST_CHAT, hostId: 'runtime:env-gone' }}
        decided={vi.fn()}
      />
    )
    expect(screen.getByText('Let “lora” on this server send Runs to Beta?')).toBeInTheDocument()
  })

  it('checks the folder inline and registers nothing until it is a full path', () => {
    render(
      <ResearchChatMirrorCard
        card={mirrorCard({ base: null })}
        chat={ALPHA_CHAT}
        decided={vi.fn()}
      />
    )
    click('Register')
    expect(screen.getByText('Name a folder on the server')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Folder on Beta'), { target: { value: 'scratch' } })
    expect(screen.getByText('Use a full path that starts with /')).toBeInTheDocument()
    expect(screen.getByLabelText('Folder on Beta')).toHaveAttribute('aria-invalid', 'true')
    click('Register')
    expect(rpc.callRuntimeRpc).not.toHaveBeenCalled()
  })

  it('admits on the target, adopts on the home server, then approves and collapses', async () => {
    rpc.callRuntimeRpc.mockImplementation(async (_target, method) =>
      method === 'researchMirror.admit'
        ? ADMITTED
        : { mirror: { ...ADMITTED.mirror, role: 'home' } }
    )
    const approved = testProposal({
      state: 'approved',
      decision: { decision: 'approved', note: null, by: 'user', at: '2026-12-14T09:05:00.000Z' }
    })
    api.researchProposals.decide.mockResolvedValue({ proposal: approved })
    const decided = vi.fn()
    render(<ResearchChatMirrorCard card={mirrorCard()} chat={ALPHA_CHAT} decided={decided} />)
    fireEvent.change(screen.getByLabelText('Folder on Beta'), { target: { value: '/scratch/me' } })
    fireEvent.change(screen.getByLabelText('Max GPUs'), { target: { value: '4' } })
    click('Register')
    await waitFor(() =>
      expect(decided).toHaveBeenCalledWith('Registered a mirror on Beta for “lora”')
    )
    const [admit, adopt] = rpc.callRuntimeRpc.mock.calls
    expect(admit?.[0]).toEqual({ kind: 'environment', environmentId: 'env-beta' })
    expect(admit?.[1]).toBe('researchMirror.admit')
    expect(admit?.[2]).toMatchObject({
      terms: { base: '/scratch/me', maxGpus: 4, maxHours: null, home: { label: 'ALPHA' } }
    })
    expect(adopt?.[0]).toEqual({ kind: 'environment', environmentId: 'env-alpha' })
    expect(adopt?.[1]).toBe('researchMirror.adopt')
    expect(api.researchProposals.decide).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p-1', decision: 'approved' })
    )
  })

  it('stays a card with the reason when the home server refuses, after taking the target’s half back', async () => {
    rpc.callRuntimeRpc.mockImplementation(async (_target, method) => {
      if (method === 'researchMirror.adopt') {
        throw new Error('Phone access is off on ALPHA.')
      }
      return method === 'researchMirror.admit' ? ADMITTED : { revoked: true }
    })
    const decided = vi.fn()
    render(<ResearchChatMirrorCard card={mirrorCard()} chat={ALPHA_CHAT} decided={decided} />)
    click('Register')
    expect(await screen.findByRole('alert')).toHaveTextContent('Phone access is off on ALPHA.')
    expect(rpc.callRuntimeRpc.mock.calls.map((call) => call[1])).toEqual([
      'researchMirror.admit',
      'researchMirror.adopt',
      'researchMirror.revoke'
    ])
    expect(api.researchProposals.decide).not.toHaveBeenCalled()
    expect(decided).not.toHaveBeenCalled()
  })

  it('names a server Aster does not know without calling anything', async () => {
    render(
      <ResearchChatMirrorCard
        card={mirrorCard({ server: 'GAMMA' })}
        chat={ALPHA_CHAT}
        decided={vi.fn()}
      />
    )
    click('Register')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Aster does not know a server named GAMMA'
    )
    expect(rpc.callRuntimeRpc).not.toHaveBeenCalled()
  })

  it('declines through the Experiment page’s call, and the receipt says so', async () => {
    const declined = testProposal({
      state: 'rejected',
      decision: { decision: 'rejected', note: null, by: 'user', at: '2026-12-14T09:05:00.000Z' }
    })
    api.researchProposals.decide.mockResolvedValue({ proposal: declined })
    const decided = vi.fn()
    render(<ResearchChatMirrorCard card={mirrorCard()} chat={ALPHA_CHAT} decided={decided} />)
    click('Decline')
    await waitFor(() => expect(decided).toHaveBeenCalledWith('Declined a mirror on Beta'))
    expect(api.researchProposals.decide).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'p-1', decision: 'rejected', note: null })
    )
    expect(rpc.callRuntimeRpc).not.toHaveBeenCalled()
  })
})
