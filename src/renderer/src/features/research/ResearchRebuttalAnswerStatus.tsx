import { AnimatedCheck } from '@/components/ui/animated-check'
import { ToggleGroup } from '@/components/ui/toggle-group'
import { translate } from '@/i18n/i18n'
import type { RebuttalClusterStatus } from '../../../../research-harness/research-rebuttal-model.mjs'
import { ResearchRebuttalStatusChoice } from './ResearchRebuttalStatusChoice'

function statusLabel(status: RebuttalClusterStatus): string {
  switch (status) {
    case 'todo':
      return translate('research.rebuttal.status.todo', 'To do')
    case 'drafting':
      return translate('research.rebuttal.status.drafting', 'Drafting')
    case 'done':
      return translate('research.rebuttal.status.done', 'Ready')
  }
}

/** To do, Drafting or Ready for one reply; Ready waits until the reply has text. */
export function ResearchRebuttalAnswerStatus({
  status: current,
  answerLabel,
  readOnly,
  replyEmpty,
  onChange
}: {
  status: RebuttalClusterStatus
  answerLabel: string
  readOnly: boolean
  replyEmpty: boolean
  onChange: (status: RebuttalClusterStatus) => void
}): React.JSX.Element {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="xs"
      value={current}
      disabled={readOnly}
      aria-label={translate('research.rebuttal.answer.statusOf', 'Status of {{label}}', {
        label: answerLabel
      })}
      onValueChange={(value) => {
        if (value === 'done' && replyEmpty) {
          return
        }
        if (value === 'todo' || value === 'drafting' || value === 'done') {
          onChange(value)
        }
      }}
    >
      {(['todo', 'drafting', 'done'] as const).map((status) => (
        <ResearchRebuttalStatusChoice
          key={status}
          status={status}
          needsReply={status === 'done' && !readOnly && replyEmpty}
        >
          {status === 'done' ? (
            // Why the hidden twin: Ready keeps the check's width, so marking it
            // never shifts the control under the pointer.
            <span className="inline-grid place-items-center">
              <span
                aria-hidden
                className="invisible col-start-1 row-start-1 inline-flex items-center gap-1"
              >
                <span className="size-3" />
                {statusLabel(status)}
              </span>
              <span className="col-start-1 row-start-1 inline-flex items-center gap-1">
                {/* Mounted only when Ready: the check draws itself as the reply is marked. */}
                {current === 'done' ? (
                  <span className="inline-flex text-status-success">
                    <AnimatedCheck className="size-4" />
                  </span>
                ) : null}
                {statusLabel(status)}
              </span>
            </span>
          ) : (
            statusLabel(status)
          )}
        </ResearchRebuttalStatusChoice>
      ))}
    </ToggleGroup>
  )
}
