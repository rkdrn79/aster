import { STATUS_METHODS } from './status'
import { RESEARCH_RECORD_METHODS } from './research-records'
import { RESEARCH_PROJECT_METHODS } from './research-project'
import { RESEARCH_DECISION_METHODS } from './research-decisions'
import { RESEARCH_HOST_RECORD_METHODS } from './research-host-records'
import { RESEARCH_LIBRARY_METHODS } from './research-library'
import { RESEARCH_DEADLINES_METHODS } from './research-deadlines'
import { RESEARCH_COMPUTE_METHODS } from './research-compute'
import { SIDEBAR_INPUT_METHODS } from './sidebar-inputs'
import { ORCAD_TERMINAL_CENSUS_METHODS } from './orcad-terminal-census'
import { ORCAD_MIGRATION_METHODS } from './orcad-migration'
import { AI_VAULT_METHODS } from './ai-vault'
import { AUTOMATION_METHODS } from './automations'
import { REPO_METHODS } from './repo'
import { WORKTREE_METHODS } from './worktree'
import { REFERENCE_METHODS } from './reference'
import { TERMINAL_METHODS } from './terminal'
import { TERMINAL_ORPHAN_METHODS } from './terminal-orphan'
import { BROWSER_CORE_METHODS } from './browser-core'
import { BROWSER_IDENTITY_METHODS } from './browser-identity-rpc'
import { BROWSER_EXTRA_METHODS } from './browser-extras'
import { BROWSER_SCREENCAST_METHODS } from './browser-screencast'
import { BROWSER_CLIENT_HOST_METHODS } from './browser-client-host'
import { DESKTOP_BROWSER_BRIDGE_RPC_METHODS } from './desktop-browser-bridge'
import { BROWSER_CLIENT_FILE_CHANNEL_METHODS } from './browser-client-file-channel'
import { BROWSER_NETWORK_TUNNEL_METHODS } from './browser-network-tunnel'
import { ORCHESTRATION_METHODS } from './orchestration'
import { NOTIFICATION_METHODS } from './notifications'
import { STATS_METHODS } from './stats'
import { DIAGNOSTICS_METHODS } from './diagnostics'
import { RESEARCH_GPU_METHODS } from './research-gpu'
import { RESEARCH_MODEL_METHODS } from './research-model'
import { RESEARCH_GRAPH_METHODS } from './research-graph'
import { RESEARCH_INBOX_METHODS } from './research-inbox'
import { RESEARCH_REMOTE_RUN_METHODS } from './research-remote-run'
import { RESEARCH_MIRROR_METHODS } from './research-mirror'
import { RESEARCH_RUN_METHODS } from './research-runs'
import { RESEARCH_WORKERS_RPC_METHODS } from './research-workers'
import { TERMINAL_DAEMON_METHODS } from './terminal-daemon'
import { ACCOUNT_METHODS } from './accounts'
import { ANTIGRAVITY_ACCOUNT_METHODS } from './antigravity-accounts'
import { USAGE_CREDENTIAL_METHODS } from './usage-credentials'
import { PREFLIGHT_METHODS } from './preflight'
import { COMPUTER_METHODS } from './computer'
import { SESSION_TAB_METHODS } from './session-tabs'
import { NATIVE_CHAT_METHODS } from './native-chat'
import { FILE_METHODS } from './files'
import { GIT_METHODS } from './git'
import { GITHUB_METHODS } from './github'
import { GITLAB_METHODS } from './gitlab'
import { HOSTED_REVIEW_METHODS } from './hosted-review'
import { LINEAR_METHODS } from './linear'
import { LINEAR_AGENT_ACCESS_METHODS } from './linear-agent-access'
import { JIRA_METHODS } from './jira'
import { SSH_METHODS } from './ssh'
import { MANAGED_SERVER_METHODS } from './managed-server'
import { SPEECH_METHODS } from './speech'
import { CLIENT_UI_METHODS } from './client-ui'
import { CLIENT_EVENT_METHODS } from './client-events'
import { WORKSPACE_PORT_METHODS } from './workspace-ports'
import { PLUGIN_METHODS } from './plugins'
import { SKILL_METHODS } from './skills'
import { CLIPBOARD_METHODS } from './clipboard'
import { HOST_CAPABILITY_METHODS } from './host-capabilities'
import { MOBILE_WEB_BUNDLE_METHODS } from './mobile-web-bundle'
import { RUNTIME_CLIENT_CAPABILITY_METHODS } from './runtime-client-capabilities'
import { EMULATOR_METHODS } from './emulator'
import { PAIRING_METHODS } from './pairing'
import { PHONE_NOTIFY_METHODS } from './phone-notify'
import { PHONE_RELAY_METHODS } from './phone-relay'
import { MOBILE_RELAY_HOSTS_METHODS } from './mobile-relay-hosts'
import { MOBILE_PROJECT_SECTIONS_METHODS } from './mobile-project-sections'
import { UPDATER_METHODS } from './updater'
import { AUTOMATIC_WORK_METHODS } from './automatic-work'
import { AGENT_SESSION_METHODS } from './agent-session'
import { STRUCTURED_AGENT_SESSION_METHODS } from './structured-agent-session'
import { STRUCTURED_AGENT_SESSION_ATTACHMENT_METHODS } from './structured-agent-session-attachments'
import { STRUCTURED_AGENT_SESSION_VISUAL_METHODS } from './structured-agent-session-visual'
import { STRUCTURED_AGENT_SESSION_AGENTS_METHODS } from './structured-agent-session-agents'
import { MANAGED_RUNTIME_INSTALL_METHODS } from './managed-runtime-install'
import { ARTIFACT_METHODS } from './artifacts'
import { AGENT_HOOK_METHODS } from './agent-hooks'
import { AGENT_LAUNCH_METHODS } from './agent-launch'
import {
  LAYOUT_APPLY_METHODS,
  LAYOUT_VIEW_REPORT_METHODS,
  WORKSPACE_LAYOUT_METHODS
} from './workspace-layout'
import { ORCA_LAYOUT_OWNER_IS_MAIN } from '../../../../shared/layout-owner-switch'
import { ORCA_SIDEBAR_INPUTS_IS_MAIN } from '../../../../shared/sidebar-inputs-switch'

// Why: a flat manifest keeps registration order explicit and provides one
// grep-point for "what methods does the RPC server expose?" — useful when
// auditing the security boundary or wiring new CLI commands.
export const ALL_RPC_METHODS = [
  ...STATUS_METHODS,
  ...RESEARCH_RECORD_METHODS,
  ...RESEARCH_PROJECT_METHODS,
  ...RESEARCH_DECISION_METHODS,
  ...RESEARCH_HOST_RECORD_METHODS,
  ...RESEARCH_LIBRARY_METHODS,
  ...RESEARCH_DEADLINES_METHODS,
  ...RESEARCH_COMPUTE_METHODS,
  ...ORCAD_TERMINAL_CENSUS_METHODS,
  ...ORCAD_MIGRATION_METHODS,
  ...AGENT_HOOK_METHODS,
  ...AI_VAULT_METHODS,
  ...ARTIFACT_METHODS,
  ...AUTOMATION_METHODS,
  ...REPO_METHODS,
  ...WORKTREE_METHODS,
  ...REFERENCE_METHODS,
  ...AGENT_SESSION_METHODS,
  ...STRUCTURED_AGENT_SESSION_METHODS,
  ...STRUCTURED_AGENT_SESSION_ATTACHMENT_METHODS,
  ...STRUCTURED_AGENT_SESSION_VISUAL_METHODS,
  ...STRUCTURED_AGENT_SESSION_AGENTS_METHODS,
  ...MANAGED_RUNTIME_INSTALL_METHODS,
  ...AGENT_LAUNCH_METHODS,
  ...TERMINAL_METHODS,
  ...TERMINAL_ORPHAN_METHODS,
  ...BROWSER_CORE_METHODS,
  ...BROWSER_IDENTITY_METHODS,
  ...BROWSER_SCREENCAST_METHODS,
  ...BROWSER_EXTRA_METHODS,
  ...BROWSER_CLIENT_HOST_METHODS,
  ...DESKTOP_BROWSER_BRIDGE_RPC_METHODS,
  ...BROWSER_CLIENT_FILE_CHANNEL_METHODS,
  ...BROWSER_NETWORK_TUNNEL_METHODS,
  ...ORCHESTRATION_METHODS,
  ...NOTIFICATION_METHODS,
  ...STATS_METHODS,
  ...DIAGNOSTICS_METHODS,
  ...RESEARCH_GPU_METHODS,
  ...RESEARCH_MODEL_METHODS,
  ...RESEARCH_GRAPH_METHODS,
  ...RESEARCH_INBOX_METHODS,
  ...RESEARCH_REMOTE_RUN_METHODS,
  ...RESEARCH_MIRROR_METHODS,
  ...RESEARCH_RUN_METHODS,
  ...RESEARCH_WORKERS_RPC_METHODS,
  ...TERMINAL_DAEMON_METHODS,
  ...ACCOUNT_METHODS,
  ...ANTIGRAVITY_ACCOUNT_METHODS,
  ...USAGE_CREDENTIAL_METHODS,
  ...PREFLIGHT_METHODS,
  ...COMPUTER_METHODS,
  ...SESSION_TAB_METHODS,
  ...WORKSPACE_LAYOUT_METHODS,
  // Switch point: a window-owned build registers no layout command.
  ...(ORCA_LAYOUT_OWNER_IS_MAIN ? [...LAYOUT_APPLY_METHODS, ...LAYOUT_VIEW_REPORT_METHODS] : []),
  ...NATIVE_CHAT_METHODS,
  ...FILE_METHODS,
  ...GIT_METHODS,
  ...GITHUB_METHODS,
  ...GITLAB_METHODS,
  ...HOSTED_REVIEW_METHODS,
  ...LINEAR_METHODS,
  ...LINEAR_AGENT_ACCESS_METHODS,
  ...JIRA_METHODS,
  ...SSH_METHODS,
  ...MANAGED_SERVER_METHODS,
  ...SPEECH_METHODS,
  ...WORKSPACE_PORT_METHODS,
  ...PLUGIN_METHODS,
  ...SKILL_METHODS,
  ...CLIPBOARD_METHODS,
  ...HOST_CAPABILITY_METHODS,
  ...MOBILE_WEB_BUNDLE_METHODS,
  ...RUNTIME_CLIENT_CAPABILITY_METHODS,
  ...CLIENT_EVENT_METHODS,
  ...CLIENT_UI_METHODS,
  ...EMULATOR_METHODS,
  ...PAIRING_METHODS,
  ...PHONE_NOTIFY_METHODS,
  ...PHONE_RELAY_METHODS,
  ...MOBILE_RELAY_HOSTS_METHODS,
  ...MOBILE_PROJECT_SECTIONS_METHODS,
  // Switch point: a window-fed build publishes no sidebar input.
  ...(ORCA_SIDEBAR_INPUTS_IS_MAIN ? SIDEBAR_INPUT_METHODS : []),
  ...UPDATER_METHODS,
  ...AUTOMATIC_WORK_METHODS
]
