import type { ResearchHubScope } from './research-hub-scope'

// Every project counts as settled. The 1.4.2 upgrade once closed, on their server, the hub chats
// 1.4.1's × had only hidden; on some machines it never finished, and a desktop must never close a
// server's chat on its own. A chat its host lists is open: a tab if the person has it on the strip,
// else listed under the project's Chats (1.4.3 rules). Nothing is closed for an upgrade.

/** Whether a project is past the 1.4.1 upgrade: always, so no chat its host lists counts as closed. */
export function researchHubReconciled(_scope: ResearchHubScope | null): boolean {
  return true
}

/** The same, for a component. */
export function useResearchHubReconciled(scope: ResearchHubScope | null): boolean {
  return researchHubReconciled(scope)
}
