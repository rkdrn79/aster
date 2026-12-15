// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  phoneHostsNotConnectedCount,
  sortPhoneHostRows,
  type PhoneHostRow
} from './phone-hosts-model'
import { usePhoneServersSheet } from './phone-hosts-sheet-store'

const hosts = vi.hoisted(() => ({
  list: vi.fn(),
  connection: vi.fn(),
  connect: vi.fn(),
  add: vi.fn(),
  switchTo: vi.fn(),
  forget: vi.fn()
}))

vi.mock('@/web/web-paired-hosts', () => ({
  listPairedHosts: hosts.list,
  readPairedHostConnection: hosts.connection,
  connectPairedHost: hosts.connect,
  subscribePairedHostList: () => () => undefined,
  subscribePairedHostConnections: () => () => undefined,
  addPairedHost: hosts.add,
  switchActivePairedHost: hosts.switchTo,
  forgetPairedHost: hosts.forget
}))
vi.mock('../use-phone-host-status', () => ({
  usePhoneHostStatus: () => ({
    name: 'VEGA',
    endpoint: 'vega.example',
    state: 'connected',
    connection: 'connected',
    appVersion: null
  })
}))

const rows = (...entries: Partial<PhoneHostRow>[]): PhoneHostRow[] =>
  entries.map((entry, index) => ({
    id: `host-${index}`,
    name: `Host ${index}`,
    endpoint: null,
    active: index === 0,
    connection: 'connected',
    ...entry
  }))

beforeEach(() => {
  hosts.list.mockReturnValue([
    { id: 'vega', name: 'VEGA', endpoint: 'vega.example:443', active: true },
    { id: 'beta', name: 'Beta', endpoint: 'beta.example:443', active: false }
  ])
  hosts.connection.mockImplementation((id: string) => (id === 'beta' ? 'offline' : 'connected'))
  hosts.add.mockResolvedValue({ ok: false, message: 'Cannot reach Aster at beta.example.' })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  usePhoneServersSheet.setState({ open: false })
})

describe('server rows', () => {
  it('counts only the servers other than the active one that cannot be reached', () => {
    expect(
      phoneHostsNotConnectedCount(
        rows({ connection: 'offline' }, { connection: 'offline' }, { connection: 'revoked' }, {})
      )
    ).toBe(2)
  })

  it('puts the active server first and keeps the rest in the order paired', () => {
    const sorted = sortPhoneHostRows(
      rows({ active: false, name: 'A' }, { active: true, name: 'B' }, { active: false, name: 'C' })
    )
    expect(sorted.map((row) => row.name)).toEqual(['B', 'A', 'C'])
  })
})

describe('the Servers sheet', () => {
  async function openSheet(): Promise<void> {
    const { PhoneServersSheet } = await import('./PhoneServersSheet')
    render(<PhoneServersSheet />)
    usePhoneServersSheet.setState({ open: true })
    await screen.findByText('VEGA')
  }

  it('lists every paired server with its state, and opens the others before asking them', async () => {
    await openSheet()
    expect(screen.getByText('Beta')).toBeInTheDocument()
    expect(screen.getByText(/Server not connected · beta\.example:443/)).toBeInTheDocument()
    expect(screen.getByText(/Connected · vega\.example:443/)).toBeInTheDocument()
    expect(screen.getByText('In use')).toBeInTheDocument()
    expect(hosts.connect).toHaveBeenCalledWith('beta')
    expect(hosts.connect).not.toHaveBeenCalledWith('vega')
  })

  it("switches to another server only from that server's own row", async () => {
    await openSheet()
    fireEvent.click(screen.getByRole('button', { name: 'Use this server' }))
    expect(hosts.switchTo).toHaveBeenCalledWith('beta', expect.any(Function))
  })

  it('asks before forgetting a server, and says what that does', async () => {
    await openSheet()
    const forget = screen.getAllByRole('button', { name: 'Forget' })
    fireEvent.click(forget[1])
    expect(hosts.forget).not.toHaveBeenCalled()
    expect(screen.getByText(/still lists this phone until you remove it there/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Forget it' }))
    expect(hosts.forget).toHaveBeenCalledWith('beta', expect.any(Function))
  })

  it('shows why a link could not be paired and keeps what was typed', async () => {
    await openSheet()
    const link = screen.getByLabelText('Pairing link')
    fireEvent.change(link, { target: { value: 'aster://pair?code=abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pair this server' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Cannot reach Aster at beta.example.'
    )
    expect(hosts.add).toHaveBeenCalledWith({ name: '', pairingCode: 'aster://pair?code=abc' })
    expect(link).toHaveValue('aster://pair?code=abc')
  })

  it('does not reload the page for a server added beside the active one', async () => {
    const reload = vi.fn()
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload },
      writable: true
    })
    hosts.add.mockResolvedValue({
      ok: true,
      host: { id: 'gamma', name: 'GAMMA', endpoint: 'gamma.example', active: false },
      alreadyPaired: false,
      reloadNeeded: false
    })
    await openSheet()
    fireEvent.change(screen.getByLabelText('Pairing link'), { target: { value: 'link' } })
    fireEvent.click(screen.getByRole('button', { name: 'Pair this server' }))
    await waitFor(() => expect(screen.getByText('Paired GAMMA')).toBeInTheDocument())
    expect(reload).not.toHaveBeenCalled()
  })
})
