/** The waiting line while chat agents hold a server update back: working ones, and ones whose turn
 *  ended but that wait on background shells, subagents or research watches they started. */
import { translate } from '@/i18n/i18n'

export function agentsWorkingLine(agents: number, waiting: number, hostLabel: string): string {
  if (waiting > 0) {
    return agents > 0
      ? agentsWorkingAndWaitingLine(agents, waiting, hostLabel)
      : agentsWaitingLine(waiting, hostLabel)
  }
  return translate(
    'auto.components.settings.serverAutoUpdate.waitingAgents',
    'Update waiting: {{count}} agents working on {{host}}',
    {
      count: agents,
      host: hostLabel,
      defaultValue_one: 'Update waiting: {{count}} agent working on {{host}}'
    }
  )
}

/** Agents whose turn ended but that wait on background shells, subagents or research watches. */
function agentsWaitingLine(waiting: number, hostLabel: string): string {
  return translate(
    'auto.components.settings.serverAutoUpdate.waitingBackground',
    'Update waiting: {{count}} agents waiting on background work on {{host}}',
    {
      count: waiting,
      host: hostLabel,
      defaultValue_one: 'Update waiting: {{count}} agent waiting on background work on {{host}}'
    }
  )
}

function agentsWorkingAndWaitingLine(agents: number, waiting: number, hostLabel: string): string {
  return translate(
    'auto.components.settings.serverAutoUpdate.waitingAgentsAndBackground',
    'Update waiting: {{working}}, {{waiting}} on {{host}}',
    {
      working: translate(
        'auto.components.settings.serverAutoUpdate.agentsWorkingPart',
        '{{count}} agents working',
        { count: agents, defaultValue_one: '{{count}} agent working' }
      ),
      waiting: translate(
        'auto.components.settings.serverAutoUpdate.agentsWaitingPart',
        '{{count}} waiting on background work',
        { count: waiting, defaultValue_one: '{{count}} waiting on background work' }
      ),
      host: hostLabel
    }
  )
}
