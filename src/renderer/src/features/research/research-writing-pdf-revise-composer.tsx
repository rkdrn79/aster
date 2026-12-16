import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MessageSquareText, X } from 'lucide-react'
import type { PdfTextSelection } from '@/components/editor/pdf-text-selection'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { isEditorModelDirty } from '@/components/editor/editor-save-disk-precondition'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useAppStore } from '@/store'
import { structuredAgentSessionOwnerForTab } from '@/runtime/structured-agent-session-owner'
import { selectResearchWorkspaceContext } from './research-workspace-context'
import {
  validateWritingAgentBinding,
  writingAgentBindingError
} from './research-writing-agent-binding'
import {
  formatPdfRevisionRange,
  sendWritingPdfRevision,
  type PdfRevisionSource
} from './research-writing-pdf-agent-send'
import { useWritingPdfSourceLocation } from './research-writing-pdf-source-location'
import { startProjectPdfRevision } from './research-writing-pdf-background-revision'
import { useResearchRecords } from './research-records-store'
import { writingAgentScopeKey } from './research-conversation-home'
import { requestWritingAgentFocus } from './research-writing-agent-focus'
import { translate } from '@/i18n/i18n'

export function ResearchWritingPdfReviseComposer({
  experiment,
  projectOnly = false,
  source,
  selection,
  onClose,
  onSent
}: {
  experiment: ExperimentRecord
  projectOnly?: boolean
  source: PdfRevisionSource
  selection: PdfTextSelection
  onClose: () => void
  onSent?: (sessionId: string) => void
}): React.JSX.Element {
  const [instruction, setInstruction] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const sendingRef = useRef(false)
  const location = useWritingPdfSourceLocation(
    experiment,
    projectOnly,
    { pdfPath: source.pdfFile.relativePath, mainSourcePath: source.mainTeXFile.relativePath },
    selection
  )

  async function send(): Promise<void> {
    if (sendingRef.current) {
      return
    }
    const state = useAppStore.getState()
    const workspace = selectResearchWorkspaceContext(state)
    if (
      workspace.workspaceId !== experiment.workspaceId ||
      workspace.hostId !== experiment.hostId
    ) {
      setMessage(
        translate(
          'research.writing.pdfRevise.workspace',
          'Return to this manuscript workspace before sending the revision.'
        )
      )
      return
    }
    const boundSessionId = projectOnly
      ? useResearchRecords.getState().document?.writingAgentSessionByScope[
          writingAgentScopeKey({ hostId: experiment.hostId, workspaceId: experiment.workspaceId })
        ]
      : experiment.writingAgentSessionId
    const tab = (state.unifiedTabsByWorktree[experiment.workspaceId] ?? []).find(
      (candidate) => candidate.entityId === boundSessionId
    )
    const check =
      projectOnly && !boundSessionId
        ? null
        : validateWritingAgentBinding({
            experiment,
            boundSessionId,
            currentWorkspaceId: workspace.workspaceId,
            currentHostId: workspace.hostId,
            tab,
            tabOwnerHostId: tab ? structuredAgentSessionOwnerForTab(state, tab) : null
          })
    if (check && !check.ok && !projectOnly) {
      setMessage(writingAgentBindingError(check.reason))
      return
    }
    if (
      state.openFiles.some(
        (file) =>
          file.worktreeId === experiment.workspaceId &&
          file.relativePath.toLowerCase().endsWith('.tex') &&
          (isEditorModelDirty(state, file) || Boolean(file.externalMutation))
      )
    ) {
      setMessage(
        translate(
          'research.writing.pdfRevise.unsaved',
          'Save or resolve open TeX edits before sending; the PDF does not identify its source file.'
        )
      )
      return
    }
    sendingRef.current = true
    setSending(true)
    setMessage(null)
    try {
      if (projectOnly && !check?.ok) {
        const failure = await startProjectPdfRevision({
          project: experiment,
          source,
          selection,
          instruction
        })
        if (failure) {
          setMessage(failure)
        } else {
          onClose()
        }
        return
      }
      if (!check?.ok) {
        return
      }
      const result = await sendWritingPdfRevision({
        source,
        selection,
        instruction,
        binding: check.binding,
        location: location === 'finding' ? null : location
      })
      if (result.status === 'sent') {
        onSent?.(check.binding.sessionId)
        if (projectOnly) {
          requestWritingAgentFocus(experiment.id)
        }
        onClose()
      } else if (result.status === 'invalid') {
        setMessage(result.reason)
      } else if (result.status === 'unconfirmed') {
        setMessage(
          translate(
            'research.writing.revise.unconfirmed',
            'Delivery could not be confirmed. Check the Writing chat before sending again.'
          )
        )
      } else if (result.status === 'not-ready') {
        setMessage(
          translate(
            'research.writing.revise.notReady',
            'The Writing chat is not ready yet. Try again shortly.'
          )
        )
      } else if (result.status === 'not-writable') {
        setMessage(
          translate(
            'research.writing.revise.notWritable',
            'The Writing chat did not accept the request. Your instruction is still here.'
          )
        )
      } else {
        setMessage(
          translate(
            'research.writing.revise.noConfirm',
            'The Writing chat did not confirm this request. Check the chat before retrying.'
          )
        )
      }
    } catch (cause) {
      setMessage(
        projectOnly && !check?.ok
          ? translate(
              'research.writing.pdfRevise.hostFailed',
              'Could not start the revision on the project host. {{reason}}',
              { reason: String(cause) }
            )
          : translate(
              'research.writing.revise.deliveryUnknown',
              'Could not confirm delivery. Check the Writing chat before sending again.'
            )
      )
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }

  const left = Math.max(12, Math.min(selection.anchor.x, window.innerWidth - 460))
  const top = Math.max(12, Math.min(selection.anchor.y, window.innerHeight - 410))

  return createPortal(
    <div
      role="dialog"
      aria-label={translate('research.writing.pdfRevise.dialog', 'Revise selected PDF text')}
      className="fixed z-[100] flex max-h-[min(75vh,440px)] w-[min(28rem,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl"
      style={{ left, top }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !sending) {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="flex items-center gap-2 border-b border-border px-3 py-3">
        <MessageSquareText className="size-4 text-muted-foreground" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">
          {translate('research.writing.pdfRevise.title', 'Revise PDF text')}
        </h2>
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={translate('research.writing.pdfRevise.close', 'Close PDF revision')}
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="scrollbar-sleek min-h-0 space-y-3 overflow-y-auto p-3">
        <p className="text-xs text-muted-foreground tabular-nums">
          {translate('research.writing.pdfRevise.page', 'Page {{page}}', {
            page: selection.pageNumber
          })}
        </p>
        <blockquote className="scrollbar-sleek max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-md border-l-2 border-primary/50 bg-muted/40 p-3 text-xs">
          {selection.text}
        </blockquote>
        <label className="block space-y-1 text-xs font-medium">
          {translate('research.writing.revise.instruction', 'Instruction')}
          <Textarea
            value={instruction}
            onChange={(event) => setInstruction(event.target.value)}
            rows={3}
            autoFocus
            placeholder={translate(
              'research.writing.revise.placeholder',
              'What should change in this passage?'
            )}
            disabled={sending}
          />
        </label>
        {location && location !== 'finding' ? (
          <p className="text-xs text-muted-foreground">
            Source:{' '}
            <span className="font-mono text-foreground">
              {location.ranges.map(formatPdfRevisionRange).join(', ')}
            </span>
            {location.stale
              ? ` (${translate('research.writing.pdfRevise.stale', 'edited since the last build')})`
              : ''}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            {location === 'finding'
              ? translate('research.writing.pdfRevise.finding', 'Finding the TeX source…')
              : translate(
                  'research.writing.pdfRevise.unknown',
                  'Source line unknown; the agent will search for this passage.'
                )}
          </p>
        )}
        {message ? (
          <p role="alert" className="text-xs text-destructive">
            {message}
          </p>
        ) : null}
      </div>
      <div className="flex justify-end gap-2 border-t border-border px-3 py-3">
        <Button type="button" size="sm" variant="outline" onClick={onClose} disabled={sending}>
          {translate('research.writing.revise.cancel', 'Cancel')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={sending || location === 'finding' || !instruction.trim()}
          onClick={() => void send()}
        >
          {sending
            ? translate('research.writing.revise.sending', 'Sending…')
            : projectOnly
              ? translate('research.writing.pdfRevise.start', 'Start revision')
              : translate('research.writing.revise.send', 'Send to Writing agent')}
        </Button>
      </div>
    </div>,
    document.body
  )
}
