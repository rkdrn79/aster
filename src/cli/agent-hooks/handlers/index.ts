import type { AgentHookHandler } from '../hook-types'
import { agentRulesHandler } from './agent-rules'
import { autoWatchHandler } from './auto-watch'
import {
  briefInjectionHandler,
  compactInstructionsHandler,
  promptJournalHandler
} from './compaction'
import { loopGuardHandler } from './loop-guard'
import { memoryRecallHandler } from './memory-recall'
import { outputTrimHandler } from './output-trim'
import { rereadGuardHandler } from './reread-guard'
import { runTrackerHandler } from './run-tracker'
import { skillReferencesHandler } from './skill-references'

/**
 * Run in this order. Order matters where two handlers answer the same field: rules decide before
 * references add context, and the re-read guard claims a PostToolUse output before trimming sees it.
 */
export const AGENT_HOOK_HANDLERS: readonly AgentHookHandler[] = [
  promptJournalHandler,
  briefInjectionHandler,
  compactInstructionsHandler,
  memoryRecallHandler,
  agentRulesHandler,
  runTrackerHandler,
  rereadGuardHandler,
  outputTrimHandler,
  loopGuardHandler,
  autoWatchHandler,
  skillReferencesHandler
]
