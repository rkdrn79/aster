import type { NativeChatSubagentRow } from '../../../../shared/native-chat-transcript-projection'
import { pairToolBlocks } from '../../../../shared/native-chat-tool-pairs'
import { isTextBlock } from '../../../../shared/native-chat-types'

export type WorkerStep = { id: string; text: string; state: 'running' | 'done' | 'failed' }

export type WorkerRunDetail = { steps: WorkerStep[]; answer: string | null }

/** A subagent's newest steps and its last words, from the rows the transcript keeps for it. `describe`
 *  names one tool call, so the caller says it in the reader's language. */
export function subagentRunDetail(
  rows: readonly NativeChatSubagentRow[],
  describe: (
    call: NonNullable<ReturnType<typeof pairToolBlocks>[number]['call']>,
    result: ReturnType<typeof pairToolBlocks>[number]['result']
  ) => string,
  maxSteps = 6
): WorkerRunDetail {
  const steps: WorkerStep[] = []
  let answer: string | null = null
  for (const { message } of rows) {
    if (message.role === 'assistant') {
      const text = message.blocks
        .filter(isTextBlock)
        .map((block) => block.text.trim())
        .filter(Boolean)
        .join('\n\n')
      answer = text || answer
      continue
    }
    if (message.role !== 'tool') {
      continue
    }
    pairToolBlocks(message.blocks).forEach(({ call, result }, index) => {
      if (!call) {
        return
      }
      steps.push({
        id: `${message.id}:${call.callId ?? index}`,
        text: describe(call, result),
        state:
          call.state === 'failed' || result?.isError
            ? 'failed'
            : call.state === 'running' || (call.state === undefined && result === undefined)
              ? 'running'
              : 'done'
      })
    })
  }
  return { steps: steps.slice(-maxSteps), answer }
}
