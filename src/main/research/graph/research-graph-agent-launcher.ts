import type {
  GraphAgentCheck,
  GraphAgentLaunch,
  GraphAgentLaunchInput
} from './research-graph-advance'
import {
  createHostWorkerLauncher,
  type HostWorkerLauncherOptions
} from '../workers/research-host-worker-launch'

// Agent nodes run as Aster-launched background chats on the host that owns the project, the way
// orchestration starts a structured worker, but with the O3 chain for the node's kind of work:
// the model comes from `model resolve`, and the chain is registered on the chat so a refused model
// moves down it on its own. The launch itself is the host worker launcher's
// (workers/research-host-worker-launch.ts), shared with the art director and the workers a phone
// starts; this file only maps a graph node onto it.

export type GraphAgentLauncherOptions = HostWorkerLauncherOptions

export function createGraphAgentLauncher(options: GraphAgentLauncherOptions): {
  launchAgent: (input: GraphAgentLaunchInput) => Promise<GraphAgentLaunch>
  checkAgent: (sessionId: string) => Promise<GraphAgentCheck>
} {
  const workers = createHostWorkerLauncher(options)

  async function launchAgent(input: GraphAgentLaunchInput): Promise<GraphAgentLaunch> {
    return workers.launch({
      project: input.project,
      origin: `research-graph:${input.graphId}`,
      sessionId: input.sessionId,
      category: input.category,
      provider: input.provider,
      routeAttempt: input.routeAttempt,
      prompt: input.prompt
    })
  }

  async function checkAgent(sessionId: string): Promise<GraphAgentCheck> {
    return workers.checkSession(sessionId)
  }

  return { launchAgent, checkAgent }
}
