import { translate } from '@/i18n/i18n'
import type { ResearchRemoteRoute } from '../../../../shared/research/research-mirror'
import type { ResearchRemotePhase } from '../../../../shared/research/research-remote-run'
import { remoteRunFacts, type ResearchRunRemoteFacts } from './research-run-status-label'

/** The server, the phase and the route of a Run sent to another server, as a row needs them. */
export function researchRunRemoteFacts(
  remote:
    | { server: string; phase: ResearchRemotePhase; route?: ResearchRemoteRoute | null }
    | null
    | undefined
): ResearchRunRemoteFacts | null {
  return remote ? remoteRunFacts({ ...remote, route: remote.route ?? undefined }) : null
}

/** Until the Run starts on the other server, nothing is running: the words say where it is. */
export function researchRunRemoteWaiting(remote: ResearchRunRemoteFacts): boolean {
  return remote.phase === 'placing' || remote.phase === 'shipping' || remote.phase === 'queued'
}

/** `Sending to Beta`, `Queued on Beta`: a Run's status line while it has not started there. */
export function researchRunRemoteWaitingLabel(remote: ResearchRunRemoteFacts): string {
  return remote.phase !== 'queued'
    ? translate('research.runRemote.sending', 'Sending to {{server}}', { server: remote.server })
    : translate('research.runRemote.queued', 'Queued on {{server}}', { server: remote.server })
}

/**
 * `on Beta`, or `on Beta · relay` for a Run the home server sent through the person's relay:
 * the quiet tail of a Run's status once it runs, ended or failed to start there.
 */
export function researchRunRemoteTail(remote: ResearchRunRemoteFacts): string {
  if (remote.phase === 'failed-to-start') {
    return translate('research.runRemote.failedToStart', 'could not start on {{server}}', {
      server: remote.server
    })
  }
  return remote.route === 'relay'
    ? translate('research.runRemote.onRelay', 'on {{server}} · relay', { server: remote.server })
    : translate('research.runRemote.on', 'on {{server}}', { server: remote.server })
}

/** How the Run got there, for its details; a Run with no route went the only way there was. */
export function researchRunRemoteRouteLabel(route: ResearchRemoteRoute | undefined): string {
  return route === 'relay'
    ? translate('research.runRemote.routeRelay', 'Through your relay')
    : translate('research.runRemote.routeDesktop', 'Through the Aster desktop')
}

/** The phase alone, for the Run's details. */
export function researchRunRemotePhaseLabel(phase: ResearchRemotePhase): string {
  switch (phase) {
    case 'placing':
      return translate('research.runRemote.phase.placing', 'Waiting to be sent')
    case 'shipping':
      return translate('research.runRemote.phase.shipping', 'Sending the code')
    case 'queued':
      return translate('research.runRemote.phase.queued', 'Queued')
    case 'running':
      return translate('research.runRemote.phase.running', 'Running')
    case 'ended':
      return translate('research.runRemote.phase.ended', 'Ended')
    case 'failed-to-start':
      return translate('research.runRemote.phase.failedToStart', 'Could not start')
  }
}
