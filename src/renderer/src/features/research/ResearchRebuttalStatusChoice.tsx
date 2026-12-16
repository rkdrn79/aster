import { ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'
import type { RebuttalClusterStatus } from '../../../../research-harness/research-rebuttal-model.mjs'

/** One status of a reply; Ready waits for a reply to mark, and says so on hover. */
export function ResearchRebuttalStatusChoice({
  status,
  needsReply,
  children
}: {
  status: RebuttalClusterStatus
  needsReply: boolean
  children: React.ReactNode
}): React.JSX.Element {
  const reason = translate(
    'research.rebuttal.answer.readyNeedsReply',
    'Write a reply first, then mark it Ready'
  )
  const item = (
    <ToggleGroupItem
      value={status}
      disabled={needsReply}
      aria-description={needsReply ? reason : undefined}
    >
      {children}
    </ToggleGroupItem>
  )
  if (!needsReply) {
    if (status !== 'done') {
      return item
    }
    // Why on Ready only: it is the one status with a key while typing in the reply.
    const keys = navigator.userAgent.includes('Mac') ? '⌘↵' : 'Ctrl+↵'
    return (
      <Tooltip>
        <TooltipTrigger asChild>{item}</TooltipTrigger>
        <TooltipContent side="top">
          {translate('research.rebuttal.answer.readyHint', 'Mark Ready · {{keys}} while typing', {
            keys
          })}
        </TooltipContent>
      </Tooltip>
    )
  }
  // Why a wrapper: a disabled button takes no pointer events, so the tooltip hangs on its span.
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{item}</span>
      </TooltipTrigger>
      <TooltipContent side="top">{reason}</TooltipContent>
    </Tooltip>
  )
}
