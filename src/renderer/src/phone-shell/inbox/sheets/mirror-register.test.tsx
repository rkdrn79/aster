// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { testMirrorRequest } from '@/features/research/chat-cards/research-chat-card-mirror.test-support'
import { usePhoneInboxSheet } from '../phone-inbox-sheet-store'
import { createFixtureHosts, fixtureItem, FixtureRpcError } from '../phone-inbox-fixtures'
import { entryOf, proposalRecord, SheetHarness } from './phone-inbox-sheet.test-support'

const MIRROR = {
  id: 'mir_abcdefghijkl',
  createdAt: '2026-12-15T12:00:00.000+00:00',
  project: { name: 'lora', homePath: '/home/me/lora' },
  home: { label: 'ALPHA' },
  target: { label: 'Beta' },
  base: '/data/me/aster',
  datasets: {},
  env: {},
  maxGpus: null,
  maxHours: null
}
const CONNECTION = { endpoint: 'wss://relay.example/ws', hostPublicKeyB64: 'k', deviceToken: 't' }

const item = fixtureItem('mirror')
const asked = (state: 'pending' | 'approved' = 'pending', server = 'Beta') =>
  proposalRecord({ id: 'proposal-5', state, mirror: testMirrorRequest({ server }) })

type Options = {
  state?: 'pending' | 'approved'
  server?: string
  existing?: boolean
  admit?: () => unknown
  paired?: string[]
}

function setup(options: Options = {}) {
  const calls: string[] = []
  const api = createFixtureHosts({
    vega: {
      name: 'VEGA',
      handler: (method) => {
        calls.push(`vega:${method}`)
        switch (method) {
          case 'researchProposals.list':
            return {
              proposals: [asked(options.state ?? 'pending', options.server)],
              unreadable: []
            }
          case 'researchMirror.list':
            return {
              mirrors: options.existing ? [{ ...MIRROR, role: 'home' }] : [],
              relayHost: 'relay.example'
            }
          case 'researchMirror.adopt':
            return { mirror: { ...MIRROR, role: 'home' } }
          case 'researchProposals.decide':
            return { proposal: asked('approved') }
          default:
            return { items: [], unreadable: [], at: '' }
        }
      }
    },
    beta: {
      name: 'Beta',
      handler: (method) => {
        calls.push(`beta:${method}`)
        if (method === 'researchMirror.admit') {
          return options.admit
            ? options.admit()
            : { mirror: { ...MIRROR, role: 'target' }, connection: CONNECTION }
        }
        return { revoked: true }
      }
    },
    gamma: { name: 'GAMMA', handler: () => ({}) }
  })
  const paired = options.paired ?? ['vega', 'beta']
  const hosts = api.hosts().filter((host) => paired.includes(host.id))
  return { api: { ...api, hosts: () => hosts, calls: api.calls }, calls }
}

beforeEach(() => {
  usePhoneInboxSheet.setState({ open: null, pending: null })
})
afterEach(cleanup)

const register = () => fireEvent.click(screen.getByRole('button', { name: 'Register' }))

describe('registering a mirror from the phone', () => {
  it('registers on the target, then the home server, and only then approves, bound to the hash', async () => {
    const { api, calls } = setup()
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    const folder = await screen.findByLabelText('Folder on Beta')
    expect(folder).toHaveValue('/data/me/aster')
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    register()
    await waitFor(() =>
      expect(document.querySelector('output')).toHaveAttribute('data-phase', 'done')
    )
    expect(calls.filter((call) => /Mirror|decide/.test(call))).toEqual([
      'vega:researchMirror.list',
      'beta:researchMirror.admit',
      'vega:researchMirror.adopt',
      'vega:researchProposals.decide'
    ])
    const decide = api.calls.find((call) => call.method === 'researchProposals.decide')
    expect(decide?.params).toMatchObject({
      id: 'proposal-5',
      decision: 'approved',
      expectedHash: item.contentHash
    })
  })

  it('sends the folder and caps the person typed to the target', async () => {
    const { api } = setup()
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    const folder = await screen.findByLabelText('Folder on Beta')
    fireEvent.change(folder, { target: { value: '/scratch/me/aster' } })
    fireEvent.change(screen.getByLabelText('Max GPUs'), { target: { value: '4' } })
    fireEvent.change(screen.getByLabelText('Max hours'), { target: { value: '48' } })
    register()
    await waitFor(() =>
      expect(api.calls.some((call) => call.method === 'researchMirror.admit')).toBe(true)
    )
    const admit = api.calls.find((call) => call.method === 'researchMirror.admit')
    expect(admit?.params).toMatchObject({
      terms: { base: '/scratch/me/aster', maxGpus: 4, maxHours: 48, target: { label: 'Beta' } }
    })
  })

  it('refuses a folder that is not a full path before anything is sent', async () => {
    const { api } = setup()
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.change(await screen.findByLabelText('Folder on Beta'), {
      target: { value: 'relative/path' }
    })
    register()
    expect(await screen.findByText('Use a full path that starts with /')).toBeInTheDocument()
    expect(api.calls.some((call) => call.method.startsWith('researchMirror.admit'))).toBe(false)
  })

  it("shows the server's refusal and approves nothing when registering fails", async () => {
    const { api } = setup({
      admit: () => {
        throw new FixtureRpcError(
          'forbidden',
          "Method 'researchMirror.admit' is not available to a phone paired through phone access."
        )
      }
    })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    await screen.findByLabelText('Folder on Beta')
    register()
    expect(await screen.findByRole('alert')).toHaveTextContent('not available to a phone')
    expect(api.calls.some((call) => call.method === 'researchProposals.decide')).toBe(false)
    expect(screen.getByRole('button', { name: 'Register' })).toBeEnabled()
  })

  it('asks to pair the other server first when the phone has only the home one', async () => {
    const { api } = setup({ paired: ['vega'] })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    expect(await screen.findByText('Pair Beta first')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Register' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Open Servers' })).toBeInTheDocument()
  })

  it('asks which paired server the agent means when no name matches, and waits for the answer', async () => {
    const { api } = setup({ server: 'the big cluster', paired: ['vega', 'beta', 'gamma'] })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    const chooser = await screen.findByLabelText(/Which paired server is/)
    expect(screen.getByRole('button', { name: 'Register' })).toBeDisabled()
    fireEvent.change(chooser, { target: { value: 'beta' } })
    expect(screen.getByRole('button', { name: 'Register' })).toBeEnabled()
  })

  it('does not register twice: a mirror the home server already holds goes straight to Approve', async () => {
    const { api } = setup({ existing: true })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(document.querySelector('output')).toHaveAttribute('data-phase', 'done')
    )
    expect(api.calls.some((call) => call.method === 'researchMirror.admit')).toBe(false)
    expect(api.calls.some((call) => call.method === 'researchProposals.decide')).toBe(true)
  })

  it('registers a mirror that was approved with nothing behind it, and does not decide again', async () => {
    const { api } = setup({ state: 'approved' })
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    await screen.findByLabelText('Folder on Beta')
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull()
    register()
    expect(await screen.findByText(/Registered a mirror on Beta/)).toBeInTheDocument()
    expect(api.calls.some((call) => call.method === 'researchProposals.decide')).toBe(false)
    expect(api.calls.some((call) => call.method === 'researchMirror.adopt')).toBe(true)
  })

  it("declines without touching either server's mirrors", async () => {
    const { api } = setup()
    render(<SheetHarness entry={entryOf(item)} api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Decline' }))
    await waitFor(() =>
      expect(document.querySelector('output')).toHaveAttribute('data-phase', 'done')
    )
    const decide = api.calls.find((call) => call.method === 'researchProposals.decide')
    expect(decide?.params).toMatchObject({ decision: 'rejected', expectedHash: item.contentHash })
    expect(api.calls.some((call) => call.method === 'researchMirror.admit')).toBe(false)
  })
})
