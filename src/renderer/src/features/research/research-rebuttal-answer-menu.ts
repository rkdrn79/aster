// The actions on one reply, as the list both its ⋯ menu and its right-click menu show.
import { Bot, Copy, FilePenLine, History } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { RebuttalClusterAction } from '../../../../research-harness/research-rebuttal-model.mjs'
import type { RebuttalMenuEntry } from './ResearchRebuttalMenus'
import type { RebuttalAgentRequest } from './research-rebuttal-agent-prompts'
import { copyTextWithToast } from './research-save-to-computer'

export function answerMenuEntries({
  reply,
  slot,
  action,
  readOnly,
  onAsk,
  onVersions
}: {
  reply: string
  slot: string | null
  action: RebuttalClusterAction | null
  readOnly: boolean
  onAsk: (request: RebuttalAgentRequest) => void
  onVersions: () => void
}): RebuttalMenuEntry[] {
  return [
    {
      id: 'copy',
      label: translate('research.rebuttal.answer.copyReply', 'Copy reply'),
      icon: Copy,
      disabled: !reply.trim(),
      onSelect: () =>
        void copyTextWithToast(reply, translate('research.rebuttal.answer.replyWhat', 'reply'))
    },
    ...(slot && !readOnly
      ? [
          {
            id: 'draft',
            label: translate('research.rebuttal.answer.draftWithAgent', 'Draft with agent'),
            icon: Bot,
            onSelect: () => onAsk({ kind: 'draft', scope: { kind: 'cluster', clusterId: slot } })
          }
        ]
      : []),
    ...(slot
      ? [
          {
            id: 'versions',
            label: translate('research.rebuttal.answer.versions', 'Versions…'),
            icon: History,
            onSelect: onVersions
          }
        ]
      : []),
    ...(slot && action !== 'text' && !readOnly
      ? [
          {
            id: 'paper-change',
            label: translate(
              'research.rebuttal.answer.proposePaperChange',
              'Propose a paper change'
            ),
            icon: FilePenLine,
            onSelect: () => onAsk({ kind: 'paper-change', clusterId: slot })
          }
        ]
      : [])
  ]
}
