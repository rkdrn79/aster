import type { HandlerGroup } from './handler-group-manifest'

export const RESEARCH_LOG_HANDLER_GROUP: HandlerGroup = {
  name: 'research-log',
  keys: ['research log show', 'research log search'],
  load: async () => (await import('./handlers/research-log.js')).RESEARCH_LOG_HANDLERS
}
