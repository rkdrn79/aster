// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type {
  GraphNodeView,
  GraphView
} from '../../../../research-harness/research-graph-state.mjs'
import { RuntimeRpcCallError } from '@/runtime/runtime-rpc-result'
import { graphNodeNeighbour } from './ResearchGraphLayers'
import { ResearchGraphPanel } from './ResearchGraphPanel'

const runtime = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/runtime/runtime-rpc-client', () => ({ callRuntimeRpc: runtime.call }))
vi.mock('./research-workspace-context', () => ({
  selectResearchWorkspaceContext: () => ({
    hostId: 'runtime:env-1',
    workspaceId: 'wt-1',
    workspacePath: '/proj'
  })
}))
const hub = vi.hoisted(() => ({ bind: vi.fn(), open: vi.fn(), exitFocus: vi.fn() }))
vi.mock('./research-hub-chat', () => ({ bindResearchHubChat: hub.bind }))
vi.mock('./research-navigation', () => ({ openResearchView: hub.open }))
vi.mock('./research-panel-focus', () => ({ exitResearchPanelFocus: hub.exitFocus }))
const clipboard = vi.hoisted(() => ({ write: vi.fn(async () => undefined) }))
vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() })
}))

function node(overrides: Partial<GraphNodeView> & { id: string }): GraphNodeView {
  return {
    label: null,
    kind: 'run',
    category: null,
    state: 'pending',
    human: false,
    gpu: 0,
    server: null,
    dependsOn: [],
    writeScope: [],
    origin: 'plan',
    layer: 0,
    critical: false,
    stuckSeconds: null,
    attempts: 0,
    reason: null,
    startedAt: null,
    settledAt: null,
    workerSessionId: null,
    workerAgent: null,
    workerSessionIds: [],
    run: null,
    criteria: null,
    prompt: '',
    ...overrides
  }
}

function graph(): GraphView {
  const nodes = [
    node({
      id: 'train-200',
      state: 'waiting_person',
      human: true,
      prompt: 'Train 200 steps on 4 GPUs',
      startedAt: '2026-12-16T01:00:00.000Z'
    }),
    node({
      id: 'plot',
      kind: 'figure',
      dependsOn: ['train-200'],
      state: 'running',
      workerSessionId: 'worker-1',
      prompt: 'Plot accuracy vs steps'
    }),
    node({ id: 'eval', dependsOn: ['train-200'], state: 'failed', reason: 'OOM' })
  ]
  return {
    schema: 'aster_graph/v1',
    id: 'g1',
    name: 'Step ablation for the rebuttal',
    goal: '',
    state: 'running',
    verdict: 'unverified',
    verdictReasons: [],
    owner: null,
    createdAt: '2026-12-16T00:00:00.000Z',
    updatedAt: '2026-12-16T01:00:00.000Z',
    cancelledAt: null,
    revision: 1,
    counts: { total: 3, done: 0, running: 1, waitingPerson: 1, ready: 0, failed: 1, cancelled: 0 },
    lint: [],
    repairsLeft: {},
    extendsLeft: 0,
    topology: {
      layers: [['train-200'], ['plot', 'eval']],
      criticalPath: ['train-200', 'plot'],
      bottlenecks: []
    },
    nodes
  }
}

/** The box of one node, once the graph has been read. */
async function box(id: string): Promise<HTMLElement> {
  await screen.findByRole('list', { name: 'Layers' })
  const found = document.querySelector<HTMLElement>(`[data-graph-node="${id}"]`)
  if (!found) {
    throw new Error(`no box for ${id}`)
  }
  return found
}

function show(): ReturnType<typeof render> {
  return render(
    <TooltipProvider>
      <ResearchGraphPanel />
    </TooltipProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  Reflect.set(window, 'api', { ui: { writeClipboardText: clipboard.write } })
  runtime.call.mockImplementation(async (_target: unknown, method: string) =>
    method === 'researchGraph.list' ? { graphs: [graph()] } : { graph: graph() }
  )
})
afterEach(cleanup)

describe('graphNodeNeighbour', () => {
  const layers = [['a'], ['b', 'c', 'd'], ['e']]
  it('moves between layers with left and right and inside a layer with up and down', () => {
    expect(graphNodeNeighbour(layers, 'a', 'ArrowRight')).toBe('b')
    expect(graphNodeNeighbour(layers, 'c', 'ArrowRight')).toBe('e')
    expect(graphNodeNeighbour(layers, 'c', 'ArrowLeft')).toBe('a')
    expect(graphNodeNeighbour(layers, 'c', 'ArrowDown')).toBe('d')
    expect(graphNodeNeighbour(layers, 'b', 'ArrowUp')).toBeNull()
    expect(graphNodeNeighbour(layers, 'e', 'ArrowRight')).toBeNull()
    expect(graphNodeNeighbour(layers, 'zz', 'ArrowRight')).toBeNull()
  })
})

describe('graph panel', () => {
  it('lists the nodes by layer with one tab stop, and arrows move between them', async () => {
    show()
    const first = await box('train-200')
    expect(first).toHaveAttribute('tabindex', '0')
    expect(await box('plot')).toHaveAttribute('tabindex', '-1')
    first.focus()
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(await box('plot')).toHaveFocus()
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' })
    expect(await box('eval')).toHaveFocus()
  })

  it('gives a node that waits for the person Approve and Decline, and decides as the person', async () => {
    show()
    fireEvent.click(await box('train-200'))
    const detail = screen.getByRole('region', { name: 'Node train-200' })
    fireEvent.click(within(detail).getByRole('button', { name: 'Approve' }))
    await waitFor(() =>
      expect(runtime.call).toHaveBeenCalledWith(
        { kind: 'environment', environmentId: 'env-1' },
        'researchGraph.decide',
        { id: 'g1', node: 'train-200', decision: 'approved', note: null, worktree: 'id:wt-1' }
      )
    )
    expect(within(detail).getByRole('button', { name: 'Decline' })).toBeInTheDocument()
  })

  it('lists the same actions on right-click, copies the node id, and opens its worker in the chat', async () => {
    show()
    const plot = await box('plot')
    fireEvent.contextMenu(plot)
    const names = (await screen.findAllByRole('menuitem')).map((item) => item.textContent)
    expect(names).toEqual(
      expect.arrayContaining(['Open worker', 'Cancel', 'Copy node id', 'Copy prompt'])
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy node id' }))
    await waitFor(() => expect(clipboard.write).toHaveBeenCalledWith('plot'))
    fireEvent.contextMenu(plot)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Open worker' }))
    // Leaving focus first, so the chat the worker opens in is on screen.
    expect(hub.exitFocus).toHaveBeenCalled()
    expect(hub.bind).toHaveBeenCalledWith(
      { hostId: 'runtime:env-1', workspaceId: 'wt-1' },
      'worker-1'
    )
    expect(hub.open).toHaveBeenCalledWith('research-hub')
  })

  it('zooms with its buttons and keys, fits, and goes back to 100%', async () => {
    show()
    await box('train-200')
    const layers = screen.getByRole('list', { name: 'Layers' })
    const percent = (): string =>
      screen.getByRole('button', { name: /^Zoom \d+%/ }).textContent ?? ''
    expect(percent()).toBe('100%')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(percent()).toBe('120%')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    expect(percent()).toBe('83%')
    fireEvent.keyDown(layers.parentElement!, { key: '+' })
    expect(percent()).toBe('100%')
    fireEvent.keyDown(layers.parentElement!, { key: '-' })
    fireEvent.keyDown(layers.parentElement!, { key: '1' })
    expect(percent()).toBe('100%')
    fireEvent.click(screen.getByRole('button', { name: 'Fit to view' }))
    // happy-dom has no layout, so the view is 0 px wide and fit stays at 100%.
    expect(percent()).toBe('100%')
  })

  it('shows a quiet "server not connected" when the host is down, not a red error', async () => {
    runtime.call.mockRejectedValue(
      new RuntimeRpcCallError({
        id: 'researchGraph.list',
        ok: false,
        error: { code: 'remote_runtime_unavailable', message: 'down' },
        _meta: { runtimeId: 'r' }
      })
    )
    show()
    const status = await screen.findByText('Server not connected')
    expect(status).toHaveAttribute('role', 'status')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('says what to do when there are no graphs', async () => {
    runtime.call.mockResolvedValue({ graphs: [] })
    show()
    expect(await screen.findByText('No research graphs in this project yet')).toBeInTheDocument()
  })
})
