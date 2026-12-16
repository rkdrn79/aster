import type { PhoneSession } from './phone-sessions'
import type { PhoneStatusTone } from './PhoneListLayout'
import { translate } from '@/i18n/i18n'

export type PhoneSessionStatus = {
  /** Plain-language state for a subtitle or header. */
  label: string
  /** A pill only for states worth a glance: questions, live work, outcomes. */
  pill: { label: string; tone: PhoneStatusTone } | null
}

export function phoneSessionStatus(
  session: Pick<PhoneSession, 'state' | 'agentType' | 'running'>
): PhoneSessionStatus {
  switch (session.state) {
    case 'waiting':
    case 'blocked':
    case 'permission':
      return {
        label: translate('web.phone.session.waiting', 'Waiting for you'),
        pill: { label: translate('web.phone.home.needsYou', 'Needs you'), tone: 'attention' }
      }
    case 'working':
    case 'monitoring':
      return {
        label: translate('web.phone.session.working', 'Working'),
        pill: { label: translate('web.phone.session.working', 'Working'), tone: 'working' }
      }
    case 'failed':
      return {
        label: translate('web.phone.run.pillFailed', 'Failed'),
        pill: { label: translate('web.phone.run.pillFailed', 'Failed'), tone: 'danger' }
      }
    case 'done':
      return {
        label: translate('web.phone.run.finished', 'Finished'),
        pill: { label: translate('web.phone.session.done', 'Done'), tone: 'success' }
      }
    case 'interrupted':
      return { label: translate('web.phone.session.stopped', 'Stopped'), pill: null }
    case 'unconfirmed':
    case 'unverifiable':
      return { label: translate('web.phone.session.noUpdate', 'No recent update'), pill: null }
    case 'idle':
      return {
        label: !session.running
          ? translate('web.phone.agents.notRunning', 'Not running')
          : session.agentType
            ? translate('web.phone.session.idle', 'Idle')
            : 'Terminal',
        pill: null
      }
  }
}
