import type { ActiveAgentNotesSendResult } from '@/lib/active-agent-note-send-result'
import { sendMessageToAgent } from '@/lib/agent-message-send'
import {
  MAX_PDF_TEXT_SELECTION_LENGTH,
  type PdfTextSelection
} from '@/components/editor/pdf-text-selection'
import type { WritingAgentBinding } from './research-writing-agent-binding'
import type { ManuscriptFile } from './research-writing-source'
import {
  buildWritingPdfRevisionPrompt,
  formatPdfRevisionRange,
  type PdfRevisionLocation
} from '../../../../shared/research/worker-prompts/pdf-revision-prompt'
import { withResearchChatSkill } from './research-skill-invocation'
import { RESEARCH_SKILLS } from './research-skill-pointers'

export type PdfRevisionSendResult =
  | { status: 'invalid'; reason: string }
  | ActiveAgentNotesSendResult

export type PdfRevisionSource = {
  workspaceId: string
  workspacePath: string
  pdfFile: ManuscriptFile
  mainTeXFile: ManuscriptFile
  currentTeXFile?: ManuscriptFile | null
}

export type { PdfRevisionLocation }
export { buildWritingPdfRevisionPrompt, formatPdfRevisionRange }

export async function sendWritingPdfRevision(input: {
  source: PdfRevisionSource
  selection: PdfTextSelection
  instruction: string
  binding: WritingAgentBinding
  location?: PdfRevisionLocation | null
  send?: typeof sendMessageToAgent
}): Promise<PdfRevisionSendResult> {
  if (
    !input.instruction.trim() ||
    !input.selection.text.trim() ||
    input.selection.text.length > MAX_PDF_TEXT_SELECTION_LENGTH ||
    !Number.isSafeInteger(input.selection.pageNumber) ||
    input.selection.pageNumber < 1
  ) {
    return { status: 'invalid', reason: 'Add an instruction and select PDF text on one page.' }
  }
  return (input.send ?? sendMessageToAgent)({
    worktreeId: input.source.workspaceId,
    target: { kind: 'structured-session', sessionId: input.binding.sessionId },
    prompt: withResearchChatSkill(
      buildWritingPdfRevisionPrompt(
        input.source,
        input.selection,
        input.instruction,
        input.location
      ),
      {
        workspaceId: input.source.workspaceId,
        sessionId: input.binding.sessionId,
        skill: RESEARCH_SKILLS.writing
      }
    )
  })
}
