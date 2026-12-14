import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { CommandHandler, HandlerContext } from '../dispatch'
import { getOptionalStringFlag, getRequiredStringFlag } from '../flags'
import { printResult } from '../format'
import { RuntimeClientError } from '../runtime-client'
import { readInjectedAgentSessionId } from '../../shared/agent-session-caller-env'
import type { GraphView } from '../../research-harness/research-graph-state.mjs'

// `aster research graph …`: the host that owns the project validates, saves and schedules the
// graph (`researchGraph.*`), so the agent never has to come back to call ready or settle.

type GraphChange = { graph: GraphView; scheduled: boolean }

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function jsonFlag(ctx: HandlerContext, what: string): Promise<unknown> {
  const source = getOptionalStringFlag(ctx.flags, 'file')
  if (!source) {
    throw new RuntimeClientError('invalid_argument', `Pass ${what} as a JSON file, or - for stdin.`)
  }
  const text = source === '-' ? await readStdin() : await readFile(resolve(ctx.cwd, source), 'utf8')
  try {
    return JSON.parse(text)
  } catch (error) {
    throw new RuntimeClientError(
      'invalid_argument',
      `${what} must be JSON: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

function nodesOf(raw: unknown): unknown[] {
  const nodes =
    Array.isArray(raw) || typeof raw !== 'object' || raw === null ? raw : Reflect.get(raw, 'nodes')
  if (!Array.isArray(nodes)) {
    throw new RuntimeClientError(
      'invalid_argument',
      'Pass the nodes as a JSON list, or {"nodes": [...]}.'
    )
  }
  return nodes
}

/** This session's identity, so the host wakes this chat with the graph's updates. */
function caller(): Record<string, string> {
  const provider = process.env.CODEX_THREAD_ID
    ? 'codex'
    : process.env.CLAUDECODE === '1'
      ? 'claude-code'
      : undefined
  const entries = {
    terminalHandle: process.env.ORCA_TERMINAL_HANDLE || undefined,
    paneKey: process.env.ORCA_PANE_KEY || undefined,
    agentSessionId: readInjectedAgentSessionId(),
    provider
  }
  const caller: Record<string, string> = {}
  for (const [key, value] of Object.entries(entries)) {
    if (value) {
      caller[key] = value
    }
  }
  return caller
}

function target(ctx: HandlerContext): { project?: string; cwd: string } {
  const project = getOptionalStringFlag(ctx.flags, 'project')
  return { ...(project ? { project: resolve(ctx.cwd, project) } : {}), cwd: ctx.cwd }
}

async function summary(view: GraphView): Promise<string> {
  const { graphSummaryText } = await import('../../research-harness/research-graph-report.mjs')
  return graphSummaryText(view)
}

async function changed(result: GraphChange, lead = ''): Promise<string> {
  const lines = [lead, await summary(result.graph)].filter(Boolean)
  if (!result.scheduled) {
    lines.push(
      'Saved; this host is not scheduling graphs (an older Aster?). Update Aster, then run aster research graph track.'
    )
  }
  return lines.join('\n')
}

export const RESEARCH_GRAPH_HANDLERS: Record<string, CommandHandler> = {
  'research graph define': async (ctx) => {
    const definition = await jsonFlag(ctx, 'The graph definition')
    const response = await ctx.client.call<GraphChange>('researchGraph.define', {
      ...target(ctx),
      definition,
      replace: ctx.flags.get('force') === true || undefined,
      owner: caller()
    })
    const lint = response.result.graph.lint
    const text = await changed(
      response.result,
      `Graph ${response.result.graph.id} saved with ${response.result.graph.nodes.length} nodes.`
    )
    const tail = [
      ...(lint.length ? ['Lint (advice, not refusals):', ...lint.map((item) => `  ${item}`)] : []),
      ...(response.result.scheduled
        ? [
            'Aster runs this graph now. End your turn: this chat gets one message when nodes fail or stall, and when the graph ends.'
          ]
        : [])
    ]
    printResult(response, ctx.json, () => [text, ...tail].join('\n'))
  },
  'research graph status': async (ctx) => {
    const response = await ctx.client.call<{ graphs: GraphView[]; problems: string[] }>(
      'researchGraph.list',
      {
        ...target(ctx),
        id: getOptionalStringFlag(ctx.flags, 'id')
      }
    )
    const texts = await Promise.all(response.result.graphs.map(summary))
    printResult(response, ctx.json, ({ problems }) =>
      [
        ...(texts.length ? texts : ['No graphs in this project.']),
        ...problems.map((item) => `Unreadable: ${item}`)
      ].join('\n\n')
    )
  },
  'research graph ready': async (ctx) => {
    const response = await ctx.client.call<{ graphs: GraphView[] }>('researchGraph.list', {
      ...target(ctx),
      id: getOptionalStringFlag(ctx.flags, 'id')
    })
    printResult(
      response,
      ctx.json,
      ({ graphs }) =>
        graphs
          .map((graph) => {
            const ready = graph.nodes
              .filter((node) => node.state === 'ready')
              .map((node) => `${node.id} (${node.kind})`)
            return `${graph.id}: ${ready.length ? ready.join(', ') : 'nothing ready'}`
          })
          .join('\n') || 'No graphs in this project.'
    )
  },
  'research graph settle': async (ctx) => {
    const response = await ctx.client.call<GraphChange>('researchGraph.settle', {
      ...target(ctx),
      id: getRequiredStringFlag(ctx.flags, 'id'),
      node: getRequiredStringFlag(ctx.flags, 'node'),
      outcome: getRequiredStringFlag(ctx.flags, 'outcome'),
      reason: getOptionalStringFlag(ctx.flags, 'reason') ?? null
    })
    const text = await changed(response.result)
    printResult(response, ctx.json, () => text)
  },
  'research graph repair': async (ctx) => {
    const nodes = getOptionalStringFlag(ctx.flags, 'file')
      ? nodesOf(await jsonFlag(ctx, 'The repair nodes'))
      : []
    const response = await ctx.client.call<GraphChange>('researchGraph.repair', {
      ...target(ctx),
      id: getRequiredStringFlag(ctx.flags, 'id'),
      node: getRequiredStringFlag(ctx.flags, 'node'),
      nodes,
      owner: caller()
    })
    const text = await changed(response.result, 'Repair saved; Aster runs it now. End your turn.')
    printResult(response, ctx.json, () => text)
  },
  'research graph extend': async (ctx) => {
    const nodes = nodesOf(await jsonFlag(ctx, 'The new nodes'))
    const response = await ctx.client.call<GraphChange>('researchGraph.extend', {
      ...target(ctx),
      id: getRequiredStringFlag(ctx.flags, 'id'),
      nodes,
      owner: caller()
    })
    const text = await changed(
      response.result,
      'Extend round saved; Aster runs it now. End your turn.'
    )
    printResult(response, ctx.json, () => text)
  },
  'research graph cancel': async (ctx) => {
    const response = await ctx.client.call<GraphChange>('researchGraph.cancel', {
      ...target(ctx),
      id: getRequiredStringFlag(ctx.flags, 'id'),
      node: getOptionalStringFlag(ctx.flags, 'node'),
      reason: getOptionalStringFlag(ctx.flags, 'reason') ?? null,
      owner: caller()
    })
    const text = await changed(response.result)
    printResult(response, ctx.json, () => text)
  },
  'research graph report': async (ctx) => {
    const maxChars = getOptionalStringFlag(ctx.flags, 'max-chars')
    const response = await ctx.client.call<{ markdown: string }>('researchGraph.report', {
      ...target(ctx),
      id: getOptionalStringFlag(ctx.flags, 'id'),
      ...(maxChars ? { maxChars: Number(maxChars) } : {})
    })
    printResult(response, ctx.json, ({ markdown }) => markdown)
  },
  'research graph track': async (ctx) => {
    const response = await ctx.client.call<GraphChange>('researchGraph.track', {
      ...target(ctx),
      id: getRequiredStringFlag(ctx.flags, 'id'),
      owner: caller()
    })
    const text = await changed(
      response.result,
      response.result.scheduled ? 'Aster runs this graph now.' : ''
    )
    printResult(response, ctx.json, () => text)
    if (!response.result.scheduled) {
      process.exitCode = 1
    }
  }
}
