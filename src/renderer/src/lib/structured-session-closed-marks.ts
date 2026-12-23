import type { RuntimeClientTarget } from '../../../shared/runtime-client-target'
import { clearWebSessionCloseIntent } from '@/runtime/web-session-close-intent'
import { retireStructuredAgentSessionLaunchCancellationTombstone } from './structured-agent-session-launch-registry'

/**
 * Clears what this window keeps to hide a chat it closed, before the chat is opened again on
 * purpose (a reveal from Closed, Undo, a chat link, a branch line). Each mark only guards against a
 * late host frame resurrecting a close; left in place, it hides the chat its host now lists:
 *
 * - a cancelled launch's tombstone filters the chat out of every host frame and closes it on the
 *   host again (a paired host's tombstone lasts 30 days);
 * - a pending close intent filters the host's frames listing the chat until one does not.
 */
export function clearStructuredSessionClosedMarks(args: {
  worktreeId: string
  sessionId: string
  host: RuntimeClientTarget
}): void {
  retireStructuredAgentSessionLaunchCancellationTombstone(args.worktreeId, args.sessionId)
  if (args.host.kind === 'environment') {
    clearWebSessionCloseIntent(
      { environmentId: args.host.environmentId },
      args.worktreeId,
      `agent-session:${args.sessionId}`
    )
  }
}
