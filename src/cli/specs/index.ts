import type { CommandSpec } from '../args'
import { ACCOUNT_COMMAND_SPECS } from './account'
import { BROWSER_ADVANCED_COMMAND_SPECS } from './browser-advanced'
import { BROWSER_BASIC_COMMAND_SPECS } from './browser-basic'
import { AUTOMATION_COMMAND_SPECS } from './automations'
import { CORE_COMMAND_SPECS } from './core'
import { FILE_COMMAND_SPECS } from './file'
import { PROJECT_COMMAND_SPECS } from './project'
import { ORCHESTRATION_COMMAND_SPECS } from './orchestration'
import { COMPUTER_COMMAND_SPECS } from './computer'
import { ENVIRONMENT_COMMAND_SPECS } from './environment'
import { MANAGED_SERVER_COMMAND_SPECS } from './managed-server'
import { AGENT_HOOK_COMMAND_SPECS } from './agent-hooks'
import { AGENT_LAUNCH_COMMAND_SPECS } from './agent-launch'
import { DIAGNOSTICS_COMMAND_SPECS } from './diagnostics'
import { RESEARCH_GPU_COMMAND_SPECS } from './research-gpu'
import { RESEARCH_LOG_COMMAND_SPECS } from './research-log'
import { RESEARCH_MEMORY_COMMAND_SPECS } from './research-memory'
import { RESEARCH_MODEL_COMMAND_SPECS } from './research-model'
import { RESEARCH_GRAPH_COMMAND_SPECS } from './research-graph'
import { RESEARCH_REMOTE_RUN_COMMAND_SPECS } from './research-remote-run'
import { RESEARCH_RUN_COMMAND_SPECS } from './research-runs'
import { RESEARCH_STATE_COMMAND_SPECS } from './research-state'
import { RESEARCH_WAIT_COMMAND_SPECS } from './research-wait'
import { SPEECH_COMMAND_SPECS } from './speech'
import { TERMINAL_DAEMON_COMMAND_SPECS } from './terminal-daemon'
import { EMULATOR_COMMAND_SPECS } from './emulator'
import { INTROSPECTION_COMMAND_SPECS } from './introspection'
import { JIRA_COMMAND_SPECS } from './jira'
import { LINEAR_COMMAND_SPECS } from './linear'
import { VM_COMMAND_SPECS } from './vm'
import { SKILL_COMMAND_SPECS } from './skills'
import { ARTIFACT_COMMAND_SPECS } from './artifacts'
import { SEARCH_COMMAND_SPECS } from './search'
import { PROFILE_STATE_COMMAND_SPECS } from './profile-state'
import { REFERENCE_COMMAND_SPECS } from './reference'
import { SLACK_COMMAND_SPECS } from './slack'

export const COMMAND_SPECS: CommandSpec[] = [
  ...CORE_COMMAND_SPECS,
  ...REFERENCE_COMMAND_SPECS,
  ...SLACK_COMMAND_SPECS,
  ...ARTIFACT_COMMAND_SPECS,
  ...ACCOUNT_COMMAND_SPECS,
  ...PROJECT_COMMAND_SPECS,
  ...FILE_COMMAND_SPECS,
  ...AUTOMATION_COMMAND_SPECS,
  ...BROWSER_BASIC_COMMAND_SPECS,
  ...BROWSER_ADVANCED_COMMAND_SPECS,
  ...ORCHESTRATION_COMMAND_SPECS,
  ...COMPUTER_COMMAND_SPECS,
  ...AGENT_HOOK_COMMAND_SPECS,
  ...AGENT_LAUNCH_COMMAND_SPECS,
  ...DIAGNOSTICS_COMMAND_SPECS,
  ...RESEARCH_GPU_COMMAND_SPECS,
  ...RESEARCH_LOG_COMMAND_SPECS,
  ...RESEARCH_MEMORY_COMMAND_SPECS,
  ...RESEARCH_MODEL_COMMAND_SPECS,
  ...RESEARCH_GRAPH_COMMAND_SPECS,
  ...RESEARCH_REMOTE_RUN_COMMAND_SPECS,
  ...RESEARCH_RUN_COMMAND_SPECS,
  ...RESEARCH_STATE_COMMAND_SPECS,
  ...RESEARCH_WAIT_COMMAND_SPECS,
  ...SPEECH_COMMAND_SPECS,
  ...TERMINAL_DAEMON_COMMAND_SPECS,
  ...INTROSPECTION_COMMAND_SPECS,
  ...ENVIRONMENT_COMMAND_SPECS,
  ...MANAGED_SERVER_COMMAND_SPECS,
  ...JIRA_COMMAND_SPECS,
  ...LINEAR_COMMAND_SPECS,
  ...VM_COMMAND_SPECS,
  ...EMULATOR_COMMAND_SPECS,
  ...SKILL_COMMAND_SPECS,
  ...SEARCH_COMMAND_SPECS,
  ...PROFILE_STATE_COMMAND_SPECS
]
