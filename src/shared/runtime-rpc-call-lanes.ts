// Which lane of a server's call queue a runtime RPC waits in. Interactive work (a person's send, stop,
// answer, tab open or close, decision) has its own slots and its own small cap, so bulk readers and
// polls that fill the queue can never hold it.

/** A caller's own say that this call is a person waiting on it, whatever its method. */
export type RuntimeRpcCallLaneHint = 'interactive'

export type RuntimeRpcCallLane = 'interactive' | 'foreground' | 'background'

const BACKGROUND_METHODS: ReadonlySet<string> = new Set([
  'hostedReview.forBranch',
  'github.prForBranch',
  'github.listWorkItems',
  'github.countWorkItems',
  'git.status',
  'git.history',
  'git.conflictOperation',
  'git.branchCompare',
  'git.upstreamStatus',
  'worktree.prefetchCreateBase'
])

// Writes a person makes and waits on. Reads stay out unless the caller says so: a send's
// confirmation check passes the hint, a transcript page does not.
const INTERACTIVE_METHODS: ReadonlySet<string> = new Set([
  'agentSession.send',
  'agentSession.cancel',
  'agentSession.respondTo',
  'agentSession.respondToQuestion',
  'agentSession.respondToApproval',
  'agentSession.continueInterrupted',
  'agentSession.queuedMessageSend',
  'agentSession.queuedMessageUpdate',
  'agentSession.queuedMessageDelete',
  'agentSession.queuedMessagesResume',
  'agentSession.create',
  'agentSession.close',
  'session.tabs.activate',
  'session.tabs.close',
  'session.tabs.closeLifecycle',
  'session.tabs.createTerminal',
  'researchGraph.decide',
  'researchMemory.decide',
  'researchPlans.approve',
  'researchProposals.decide',
  'researchFindings.setStatus'
])

export function isBackgroundRuntimeMethod(method: string): boolean {
  return BACKGROUND_METHODS.has(method)
}

export function isInteractiveRuntimeMethod(method: string): boolean {
  return INTERACTIVE_METHODS.has(method)
}

// Why its own queue: these reply only when slow host work finishes (worktree.rm when Git has deleted
// the checkout, a model catalog read that waits on the first listing), so they would hold the
// foreground slots listing refreshes and sends need; the background lane's slots belong to status.
export function isLongWaitRuntimeMethod(method: string): boolean {
  return method === 'worktree.rm' || method === 'agentSession.modelCatalog'
}

export function runtimeRpcCallLane(
  method: string,
  hint?: RuntimeRpcCallLaneHint
): RuntimeRpcCallLane {
  if (hint === 'interactive' || isInteractiveRuntimeMethod(method)) {
    return 'interactive'
  }
  return isBackgroundRuntimeMethod(method) ? 'background' : 'foreground'
}
