// `graph …` commands: research graphs on the project's records. Aster's host (orcad or the
// desktop) schedules a graph once it knows of it; `graph define` tells it through
// `aster research graph track` when it runs inside an Aster agent session.
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { agentIdentityFromEnvironment } from './research-agent-identity.mjs'
import { integerOption } from './research-cli-arguments.mjs'
import { HarnessError } from './research-harness-error.mjs'
import {
  cancelGraph,
  cancelNode,
  changeGraph,
  defineGraph,
  extendGraph,
  listGraphs,
  openAttempt,
  readGraph,
  repairNode,
  settleAttempt,
  soleActiveGraph
} from './research-graph-records.mjs'
import { graphReport, graphSummaryText } from './research-graph-report.mjs'
import { deriveStates, graphView } from './research-graph-state.mjs'

const TRACK_TIMEOUT_MS = 8_000

async function readStdin() {
  const chunks = []
  for await (const chunk of process.stdin) {
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function jsonSource(source, what) {
  if (!source) {
    throw new HarnessError('usage', `Pass ${what} as a JSON file path, or - for stdin.`)
  }
  try {
    return JSON.parse(source === '-' ? await readStdin() : await readFile(source, 'utf8'))
  } catch (error) {
    throw new HarnessError('invalid_json', `${what} must be JSON: ${error.message}`)
  }
}

function nodesOf(raw) {
  return Array.isArray(raw) ? raw : raw?.nodes
}

/** Asks this session's Aster host to schedule the graph; only inside an Aster agent session. */
async function trackWithAster(project, id) {
  const command = process.env.ORCA_CLI_COMMAND?.trim()
  if (!command || process.env.ASTER_GRAPH_NO_TRACK === '1') {
    return {
      scheduled: false,
      note: 'Not inside an Aster session; run `aster research graph track` from one to start it.'
    }
  }
  const args = ['research', 'graph', 'track', id, '--project', project, '--json']
  const result = await new Promise((resolve) => {
    let child
    try {
      child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    } catch (error) {
      resolve({ code: null, out: '', err: error.message })
      return
    }
    let out = ''
    let err = ''
    const timer = setTimeout(() => child.kill('SIGTERM'), TRACK_TIMEOUT_MS)
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stderr.on('data', (chunk) => (err += chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ code: null, out, err: error.message })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, out, err })
    })
  })
  if (result.code === 0) {
    return { scheduled: true, note: null }
  }
  return {
    scheduled: false,
    note:
      (result.err || result.out).trim().split('\n').at(-1)?.slice(0, 200) || 'Aster did not answer.'
  }
}

async function graphId(project, positionals) {
  return positionals[0] ?? (await soleActiveGraph(project))
}

export const commands = {
  'graph define': {
    spec: { positionals: 1, booleans: ['--force'] },
    run: async ({ project, positionals, options }) => {
      const raw = await jsonSource(positionals[0], 'The graph definition')
      const identity = agentIdentityFromEnvironment()
      const record = await defineGraph(project, raw, {
        owner: identity?.sessionId ? identity : null,
        replace: Boolean(options['--force'])
      })
      return {
        graph: graphView(record, new Date()),
        scheduler: await trackWithAster(project, record.id)
      }
    }
  },
  'graph status': {
    spec: { positionals: 1 },
    run: async ({ project, positionals }) => {
      const now = new Date()
      if (positionals[0]) {
        return { graphs: [graphView(await readGraph(project, positionals[0]), now)], problems: [] }
      }
      const { graphs, problems } = await listGraphs(project)
      return { graphs: graphs.map((record) => graphView(record, now)), problems }
    }
  },
  'graph ready': {
    spec: { positionals: 1 },
    run: async ({ project, positionals }) => {
      const record = await readGraph(project, await graphId(project, positionals))
      const states = deriveStates(record)
      const ready = record.nodes.filter((node) => states.get(node.id) === 'ready')
      return {
        graph: record.id,
        ready: ready.map(({ id, kind, human, prompt }) => ({ id, kind, human, prompt }))
      }
    }
  },
  'graph settle': {
    spec: {
      positionals: 1,
      values: ['--node', '--outcome', '--reason'],
      required: ['--node', '--outcome']
    },
    run: async ({ project, positionals, options }) => {
      const id = await graphId(project, positionals)
      const node = options['--node']
      return changeGraph(project, id, (record, now) => {
        // Why: with no Aster host scheduling, the agent ran a ready node itself and settles it here.
        if (deriveStates(record).get(node) === 'ready') {
          openAttempt(record, node, { lane: 'manual' }, now)
        }
        return settleAttempt(
          record,
          node,
          { outcome: options['--outcome'], reason: options['--reason'], by: 'agent' },
          now
        )
      })
    }
  },
  'graph repair': {
    spec: { positionals: 1, values: ['--node', '--file'], required: ['--node'] },
    run: async ({ project, positionals, options }) => {
      const id = await graphId(project, positionals)
      const nodes = options['--file']
        ? nodesOf(await jsonSource(options['--file'], 'The repair nodes'))
        : []
      return changeGraph(project, id, (record, now) =>
        repairNode(record, options['--node'], nodes, { by: 'agent' }, now)
      )
    }
  },
  'graph extend': {
    spec: { positionals: 1, values: ['--file'], required: ['--file'] },
    run: async ({ project, positionals, options }) => {
      const id = await graphId(project, positionals)
      const nodes = nodesOf(await jsonSource(options['--file'], 'The new nodes'))
      return changeGraph(project, id, (record) => extendGraph(record, nodes))
    }
  },
  'graph cancel': {
    spec: { positionals: 1, values: ['--node', '--reason'] },
    run: async ({ project, positionals, options }) => {
      const id = await graphId(project, positionals)
      return changeGraph(project, id, (record, now) =>
        options['--node']
          ? cancelNode(record, options['--node'], { by: 'agent' }, now)
          : cancelGraph(record, { reason: options['--reason'], by: 'agent' }, now)
      )
    }
  },
  'graph report': {
    spec: { positionals: 1, values: ['--max-chars'] },
    run: async ({ project, positionals, options }) => {
      const record = await readGraph(project, await graphId(project, positionals))
      return graphReport(project, graphView(record, new Date()), {
        maxChars: integerOption(options, '--max-chars') ?? 9000
      })
    }
  }
}

function changed(result) {
  return graphSummaryText(result.graph)
}

export const textOutput = {
  'graph define': (result) =>
    [
      graphSummaryText(result.graph),
      ...(result.graph.lint.length
        ? ['Lint (advice, not refusals):', ...result.graph.lint.map((item) => `  ${item}`)]
        : []),
      result.scheduler.scheduled
        ? 'Aster schedules this graph now. End your turn: Aster wakes this chat with one summary when nodes finish, fail or stall.'
        : `Saved, not scheduled: ${result.scheduler.note}`
    ].join('\n'),
  'graph status': (result) =>
    [
      ...(result.graphs.length
        ? result.graphs.map(graphSummaryText)
        : ['No graphs in this project.']),
      ...result.problems.map((problem) => `Unreadable: ${problem}`)
    ].join('\n\n'),
  'graph ready': (result) =>
    result.ready.length
      ? [
          `Ready in ${result.graph}:`,
          ...result.ready.map(
            (node) => `  ${node.id} (${node.kind}${node.human ? ', person' : ''})`
          )
        ].join('\n')
      : `Nothing is ready in ${result.graph}.`,
  'graph settle': changed,
  'graph repair': (result) =>
    `Repair ${result.result.cycle} of node ${result.result.root}.\n${changed(result)}`,
  'graph extend': (result) =>
    `Extend round ${result.result.round}: ${result.result.added.join(', ')}.\n${changed(result)}`,
  'graph cancel': changed,
  'graph report': (result) => result.markdown
}

export const usage = `
Research graphs (<record root>/graphs/<id>.json; Aster's host schedules them, not the agent)
  graph define FILE|- [--force]         Validate and save a graph: nodes run|analysis|write|figure|
                                         audit|verify with dependsOn, writeScope, gpu, human, server.
                                         Refuses cycles, overlapping write scopes with no edge and
                                         more than 24 nodes. Inside an Aster session Aster starts it;
                                         end your turn after this
  graph status [ID]                      Each graph's nodes by layer, state, verdict, critical path
  graph ready [ID]                       Nodes whose parents are done (Aster dispatches these itself)
  graph settle [ID] --node N --outcome accepted|failed|blocked [--reason TEXT]
                                         Only for a node you ran yourself with no Aster host
  graph repair [ID] --node N [--file NODES.json|-]
                                         Re-run a failed node, or add repair nodes (2 per node)
  graph extend [ID] --file NODES.json|-  Add a round of nodes to a finished graph (2 rounds)
  graph cancel [ID] [--node N] [--reason TEXT]
  graph report [ID] [--max-chars N]      The state brief plus the graph summary and CRITERION lines
`
