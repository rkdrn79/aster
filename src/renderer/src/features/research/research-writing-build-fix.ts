import type { CompileLogProblem } from './research-writing-compile-log'
import { compileLogTail } from './research-writing-compile-log'
import {
  buildWritingMessageContext,
  buildWritingQuickPrompt
} from './research-writing-agent-prompts'
import {
  sendWritingPrompt,
  writingPromptContext,
  type WritingRecord
} from './research-writing-agent-requests'

/** Sends a failed build's problems and log tail to the Writing chat; resolves to an error or null. */
export function askWritingAgentToFixBuild(
  record: WritingRecord,
  problems: readonly CompileLogProblem[],
  log: string
): Promise<string | null> {
  const context = writingPromptContext(record)
  return sendWritingPrompt(
    record,
    buildWritingQuickPrompt(context, {
      kind: 'compile-fix',
      problems,
      logTail: compileLogTail(log)
    }),
    buildWritingMessageContext(context).key
  )
}
