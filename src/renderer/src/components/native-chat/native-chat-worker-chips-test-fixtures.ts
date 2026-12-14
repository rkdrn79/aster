import type { NativeChatSubagentEntry } from '../../../../shared/native-chat-types'
import type {
  StructuredAgentSubagentRoster,
  StructuredAgentSubagentRosterEntry
} from '../../../../shared/structured-agent-session-subagent-roster'

/** A transcript roster naming `entries`, each as the first roster row that mentions it. */
export function subagentRosterOf(
  ...entries: NativeChatSubagentEntry[]
): StructuredAgentSubagentRoster {
  return new Map<string, StructuredAgentSubagentRosterEntry>(
    entries.map((entry, index) => [
      entry.id,
      {
        entry,
        rosterItemId: `roster-${entry.id}`,
        rosterPosition: { sequence: index + 1, index: 0 },
        rosterRevision: 1
      }
    ])
  )
}
