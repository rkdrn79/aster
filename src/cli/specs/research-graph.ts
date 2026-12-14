import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'

const PROJECT = [...GLOBAL_FLAGS, 'project']

export const RESEARCH_GRAPH_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'graph', 'define'],
    summary: 'Define a research graph; the Aster host runs it and wakes this chat',
    usage: `${CLI_NAME} research graph define <file|-> [--force] [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'file', 'force'],
    positionalArgs: ['file'],
    notes: [
      'Nodes: run | analysis | write | figure | audit | verify, each with dependsOn and writeScope globs; run nodes take run.command, gpu and server; human nodes become a decision card.',
      'Refused: cycles, write scopes that overlap with no edge between the nodes, more than 24 nodes, agent prompts with none of TASK / DELIVERABLE / SCOPE / VERIFY / STOP WHEN.',
      'The host starts ready nodes within 3 agents and the free GPUs of each server, settles them from Run records and handoff files, and wakes this chat once per pass on failures, stuck nodes and the end. End your turn after this.',
      '--force replaces a finished, stopped or cancelled graph with the same id.'
    ],
    examples: [
      `${CLI_NAME} research graph define graph.json`,
      `cat graph.json | ${CLI_NAME} research graph define -`
    ]
  },
  {
    path: ['research', 'graph', 'status'],
    summary: "Each graph's nodes by layer with state, verdict and critical path",
    usage: `${CLI_NAME} research graph status [<id>] [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id'],
    positionalArgs: ['id']
  },
  {
    path: ['research', 'graph', 'ready'],
    summary: 'Nodes whose parents are done (the host starts these itself)',
    usage: `${CLI_NAME} research graph ready [<id>] [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id'],
    positionalArgs: ['id']
  },
  {
    path: ['research', 'graph', 'settle'],
    summary: 'Settle a node you ran yourself (only when no Aster host schedules the graph)',
    usage: `${CLI_NAME} research graph settle <id> --node <node> --outcome <accepted|failed|blocked> [--reason <text>] [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id', 'node', 'outcome', 'reason'],
    positionalArgs: ['id']
  },
  {
    path: ['research', 'graph', 'repair'],
    summary: 'Re-run a failed node, or add repair nodes for it (2 per node)',
    usage: `${CLI_NAME} research graph repair <id> --node <node> [--file <nodes.json|->] [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id', 'node', 'file'],
    positionalArgs: ['id'],
    notes: [
      'Without --file the node runs again. With --file, the new nodes stand in for it once they all pass; a verify node runs again after them.'
    ]
  },
  {
    path: ['research', 'graph', 'extend'],
    summary: 'Add a round of nodes to a finished graph (2 rounds)',
    usage: `${CLI_NAME} research graph extend <id> --file <nodes.json|-> [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id', 'file'],
    positionalArgs: ['id']
  },
  {
    path: ['research', 'graph', 'cancel'],
    summary: 'Cancel a graph, or one node of it',
    usage: `${CLI_NAME} research graph cancel <id> [--node <node>] [--reason <text>] [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id', 'node', 'reason'],
    positionalArgs: ['id']
  },
  {
    path: ['research', 'graph', 'report'],
    summary: 'The state brief plus the graph summary and its CRITERION lines',
    usage: `${CLI_NAME} research graph report [<id>] [--max-chars <n>] [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id', 'max-chars'],
    positionalArgs: ['id']
  },
  {
    path: ['research', 'graph', 'track'],
    summary: 'Ask this host to schedule a graph saved with the harness CLI',
    usage: `${CLI_NAME} research graph track <id> [--project <path>] [--json]`,
    allowedFlags: [...PROJECT, 'id'],
    positionalArgs: ['id']
  }
]
