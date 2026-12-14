import type { HandlerGroup } from './handler-group-manifest'

// Why: the manifest file stays under the 300-line lint limit; these entries are the core
// command groups (agent list, serve, account) and keep their order in HANDLER_GROUPS.
export const CORE_HANDLER_GROUPS: readonly HandlerGroup[] = [
  {
    name: 'agent-list',
    keys: ['agent list'],
    load: async () => (await import('./handlers/agent-list.js')).AGENT_LIST_HANDLERS
  },
  {
    name: 'core',
    keys: ['claude-teams', 'open', 'serve', 'status'],
    load: async () => (await import('./handlers/core.js')).CORE_HANDLERS
  },
  {
    name: 'serve-restore',
    keys: ['serve restore resume'],
    load: async () => (await import('./handlers/serve-restore.js')).SERVE_RESTORE_HANDLERS
  },
  {
    name: 'serve-service',
    keys: ['serve service install', 'serve service status', 'serve service uninstall'],
    load: async () => (await import('./handlers/serve-service.js')).SERVE_SERVICE_HANDLERS
  },
  {
    name: 'account',
    keys: ['account add', 'account list', 'account select', 'account rm'],
    load: async () => (await import('./handlers/account.js')).ACCOUNT_HANDLERS
  }
]
