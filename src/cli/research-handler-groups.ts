import type { HandlerGroup } from './handler-group-manifest'
import { RESEARCH_LOG_HANDLER_GROUP } from './research-log-handler-group'

// Why a file of its own: the manifest is past its size budget, and the research commands are one family.
export const RESEARCH_HANDLER_GROUPS: readonly HandlerGroup[] = [
  {
    name: 'research-host-tools',
    keys: ['research host prepare', 'research host tools'],
    load: async () =>
      (await import('./handlers/research-host-tools.js')).RESEARCH_HOST_TOOLS_HANDLERS
  },
  {
    name: 'research-gpu',
    keys: ['gpu status', 'gpu submit'],
    load: async () => (await import('./handlers/research-gpu.js')).RESEARCH_GPU_HANDLERS
  },
  {
    name: 'research-gpu-fit',
    keys: ['gpu fit'],
    load: async () => (await import('./handlers/research-gpu-fit.js')).RESEARCH_GPU_FIT_HANDLERS
  },
  {
    name: 'research-remote-run',
    keys: ['research remote-run plan', 'research remote-run launch', 'research remote-run cancel'],
    load: async () =>
      (await import('./handlers/research-remote-run.js')).RESEARCH_REMOTE_RUN_HANDLERS
  },
  {
    name: 'research-runs',
    keys: [
      'research harness-path',
      'research status',
      'research tokens',
      'research wait',
      'research watch',
      'research watch list',
      'research watch wake',
      'research watch cancel',
      'research state brief',
      'research state note',
      'research evidence',
      'research model resolve',
      'research model log'
    ],
    load: async () => (await import('./handlers/research-runs.js')).RESEARCH_RUN_HANDLERS
  },
  {
    name: 'research-graph',
    keys: [
      'research graph define',
      'research graph status',
      'research graph ready',
      'research graph settle',
      'research graph repair',
      'research graph extend',
      'research graph cancel',
      'research graph report',
      'research graph track'
    ],
    load: async () => (await import('./handlers/research-graph.js')).RESEARCH_GRAPH_HANDLERS
  },
  {
    name: 'research-memory',
    keys: [
      'research memory propose',
      'research memory approve',
      'research memory reject',
      'research memory defer',
      'research memory list',
      'research memory show',
      'research memory recall',
      'research memory edit',
      'research memory retire',
      'research memory sweep'
    ],
    load: async () => (await import('./handlers/research-memory.js')).RESEARCH_MEMORY_HANDLERS
  },
  RESEARCH_LOG_HANDLER_GROUP
]
