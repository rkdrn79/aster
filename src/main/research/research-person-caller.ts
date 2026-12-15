import type { RpcCallerIdentity } from '../runtime/rpc/rpc-caller-identity'
import { ResearchRemoteRefusal } from './remote-run/research-remote-run-deps'

/** A paired person client: this host's desktop, or a paired desktop or phone. */
export function isResearchPerson(
  caller: RpcCallerIdentity | undefined
): caller is Exclude<RpcCallerIdentity, { kind: 'local-cli' }> {
  return caller !== undefined && caller.kind !== 'local-cli'
}

/**
 * A decision on a project's records (approve, reject, edit, retire, confirm) is the person's. It
 * reaches this host from their desktop (this host's own window, or a desktop paired to this server)
 * or a paired phone. An agent's `aster` CLI on this host arrives as `local-cli`, and a transport
 * that names no caller has no identity; both are refused, the rule X2's mirror admin calls use.
 */
export function requireResearchPerson(caller: RpcCallerIdentity | undefined): void {
  if (!isResearchPerson(caller)) {
    throw new ResearchRemoteRefusal(
      'This is the person’s decision. Make it in Aster on the desktop or phone (a card in the chat, or the page that shows the record).'
    )
  }
}
