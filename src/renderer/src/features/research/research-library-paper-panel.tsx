import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Copy, ExternalLink, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { translate } from '@/i18n/i18n'
import {
  libraryScopeKey,
  type LibraryPaper,
  type LibraryScope,
  type PaperHighlight,
  type PaperReadingStatus
} from '../../../../shared/research/research-library'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { ResearchAgentChatPane } from './ResearchAgentChatPane'
import { paperBibtex, paperCitationText } from './research-library-citation'
import { ResearchLibraryHighlights } from './research-library-highlights'
import { ResearchLibraryPaperHeader } from './research-library-paper-header'
import { paperStatusLabel } from './research-library-paper-list'
import { removeLibraryPaper, updateLibraryPaper } from './research-library-paper-records'
import { ResearchLibraryReadingActions } from './research-library-reading-actions'
import {
  bindReadingSession,
  launchReadingChat,
  type ReadingRequest
} from './research-library-reading-agent'
import type { ReadingLanguageId } from './research-reading-language'
import { useResearchLibrary } from './research-library-store'
import { ResearchSegmentedTrack, researchSegmentClass } from './research-segmented-track'
import { ResearchChip } from './research-chip'
import { useResearchPanelHost } from './research-panel-host'

export type PaperPanelTab = 'overview' | 'highlights' | 'agent'

const TABS: PaperPanelTab[] = ['overview', 'highlights', 'agent']

function tabLabel(tab: PaperPanelTab): string {
  switch (tab) {
    case 'overview':
      return translate('research.library.panel.overview', 'Overview')
    case 'highlights':
      return translate('research.library.panel.highlights', 'Highlights')
    case 'agent':
      return translate('research.library.panel.readingAgent', 'Reading agent')
  }
}

const NOTES_SAVE_DELAY_MS = 800

function PaperNotes({ paper }: { paper: LibraryPaper }): React.JSX.Element {
  const [draft, setDraft] = useState(paper.notes ?? '')
  const [status, setStatus] = useState<'saved' | 'pending' | 'error'>('saved')
  const pending = useRef<string | null>(null)

  useEffect(() => {
    if (pending.current === null) {
      return
    }
    const timer = window.setTimeout(() => {
      const value = pending.current
      pending.current = null
      if (value === null) {
        return
      }
      void updateLibraryPaper(paper.id, (current) => ({
        ...current,
        notes: value.trim() ? value : undefined
      })).then(
        () => setStatus(pending.current === null ? 'saved' : 'pending'),
        () => setStatus('error')
      )
    }, NOTES_SAVE_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [draft, paper.id])

  useEffect(
    () => () => {
      // Why: switching papers within the debounce window must not drop the last keystrokes.
      const value = pending.current
      if (value !== null) {
        void updateLibraryPaper(paper.id, (current) => ({
          ...current,
          notes: value.trim() ? value : undefined
        }))
      }
    },
    [paper.id]
  )

  return (
    <section aria-label={translate('research.library.panel.notesLabel', 'Reading notes')}>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="text-xs font-medium">
          {translate('research.library.panel.notes', 'Notes')}
        </h3>
        <span className="text-2xs text-muted-foreground" role="status">
          {status === 'pending'
            ? translate('research.library.panel.notesSaving', 'Saving…')
            : status === 'error'
              ? translate('research.library.panel.notesNotSaved', 'Not saved')
              : ''}
        </span>
      </div>
      <Textarea
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value)
          pending.current = event.target.value
          setStatus('pending')
        }}
        rows={8}
        maxLength={50_000}
        placeholder={translate(
          'research.library.panel.notesPlaceholder',
          'Key claims, how it relates to your project, questions to follow up…'
        )}
        className="text-sm"
      />
    </section>
  )
}

function PaperOverview({
  paper,
  onEdit,
  onRemoved
}: {
  paper: LibraryPaper
  onEdit: () => void
  onRemoved: () => void
}): React.JSX.Element {
  const [confirmRemove, setConfirmRemove] = useState(false)
  // Why: fixed per paper so writing the first note never collapses the abstract mid-typing.
  const [abstractInitiallyOpen] = useState(() => !paper.notes)
  const sourceUrl = paper.externalUrl

  async function copy(text: string, kind: 'citation' | 'bibtex'): Promise<void> {
    try {
      await window.api.ui.writeClipboardText(text)
      toast.success(
        kind === 'citation'
          ? translate('research.library.panel.citationCopied', 'Citation copied')
          : translate('research.library.panel.bibtexCopied', 'BibTeX copied')
      )
    } catch (cause) {
      toast.error(
        kind === 'citation'
          ? translate('research.library.panel.citationCopyFailed', 'Citation could not be copied')
          : translate('research.library.panel.bibtexCopyFailed', 'BibTeX could not be copied'),
        { description: String(cause) }
      )
    }
  }

  async function setStatus(status: PaperReadingStatus): Promise<void> {
    try {
      await updateLibraryPaper(paper.id, (current) => ({ ...current, status }))
    } catch (cause) {
      toast.error(
        translate('research.library.panel.statusFailed', 'Reading status was not saved'),
        { description: String(cause) }
      )
    }
  }

  return (
    <div className="research-pane-in scrollbar-sleek min-h-0 flex-1 space-y-5 overflow-auto p-4">
      <ResearchLibraryPaperHeader paper={paper} />
      <ResearchSegmentedTrack
        role="group"
        aria-label={translate('research.library.panel.statusLabel', 'Reading status')}
        className="w-fit"
      >
        {(['unread', 'reading', 'read'] as const).map((status) => (
          <button
            key={status}
            type="button"
            aria-pressed={paper.status === status}
            data-state={paper.status === status ? 'active' : 'inactive'}
            className={researchSegmentClass(paper.status === status)}
            onClick={() => void setStatus(status)}
          >
            {paperStatusLabel(status)}
          </button>
        ))}
      </ResearchSegmentedTrack>
      <div className="flex flex-wrap gap-2">
        <ResearchChip onClick={() => void copy(paperCitationText(paper), 'citation')}>
          <Copy aria-hidden /> {translate('research.library.panel.citation', 'Citation')}
        </ResearchChip>
        <ResearchChip onClick={() => void copy(paperBibtex(paper), 'bibtex')}>
          <Copy aria-hidden /> BibTeX
        </ResearchChip>
        {sourceUrl ? (
          <ResearchChip onClick={() => void window.api.shell.openUrl(sourceUrl)}>
            <ExternalLink aria-hidden /> {translate('research.library.panel.source', 'Source')}
          </ResearchChip>
        ) : null}
        <ResearchChip tone="quiet" onClick={onEdit}>
          <Pencil aria-hidden /> {translate('research.library.panel.edit', 'Edit')}
        </ResearchChip>
      </div>
      {paper.abstract ? (
        <details open={abstractInitiallyOpen}>
          <summary className="cursor-pointer text-xs font-medium">
            {translate('research.library.panel.abstract', 'Abstract')}
          </summary>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{paper.abstract}</p>
        </details>
      ) : null}
      <PaperNotes key={paper.id} paper={paper} />
      <div className="border-t border-border pt-3">
        {confirmRemove ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {translate(
                'research.library.panel.removeConfirm',
                'Remove this paper and its highlights? The PDF file stays in the project.'
              )}
            </span>
            <Button
              size="xs"
              variant="destructive"
              onClick={() =>
                void removeLibraryPaper(paper.id).then(onRemoved, (cause: unknown) =>
                  toast.error(
                    translate('research.library.panel.removeFailed', 'Paper was not removed'),
                    { description: String(cause) }
                  )
                )
              }
            >
              {translate('research.library.panel.remove', 'Remove')}
            </Button>
            <Button size="xs" variant="ghost" onClick={() => setConfirmRemove(false)}>
              {translate('research.library.arxiv.cancel', 'Cancel')}
            </Button>
          </div>
        ) : (
          <Button size="xs" variant="ghost" onClick={() => setConfirmRemove(true)}>
            {translate('research.library.panel.removeFromLibrary', 'Remove from library')}
          </Button>
        )}
      </div>
    </div>
  )
}

export function ResearchLibraryPaperPanel({
  scope,
  paper,
  highlights,
  tab,
  language,
  onTabChange,
  onLanguageChange,
  onNavigate,
  onRequest,
  onEdit,
  onRemoved
}: {
  scope: LibraryScope
  paper: LibraryPaper
  highlights: readonly PaperHighlight[]
  tab: PaperPanelTab
  language: ReadingLanguageId
  onTabChange: (tab: PaperPanelTab) => void
  onLanguageChange: (language: ReadingLanguageId) => void
  onNavigate: (highlight: PaperHighlight) => void
  onRequest: (request: ReadingRequest) => Promise<string | null>
  onEdit: () => void
  onRemoved: () => void
}): React.JSX.Element {
  const boundSessionId = useResearchLibrary(
    (state) => state.document?.readingAgentSessionByScope[libraryScopeKey(scope)]
  )
  // Why: in a hub panel the hub chat is the reading agent; its quick actions send there.
  const inPanel = useResearchPanelHost() !== null
  const tabs = inPanel ? TABS.filter((entry) => entry !== 'agent') : TABS
  const shownTab: PaperPanelTab = inPanel && tab === 'agent' ? 'overview' : tab

  return (
    <aside
      aria-label={translate('research.library.panel.label', 'Paper details')}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <div className="flex h-10 shrink-0 items-center border-b border-border px-3">
        <ResearchSegmentedTrack role="tablist" className="w-full">
          {tabs.map((entry) => (
            <button
              key={entry}
              type="button"
              role="tab"
              aria-selected={shownTab === entry}
              data-state={shownTab === entry ? 'active' : 'inactive'}
              className={researchSegmentClass(shownTab === entry, 'flex-1 px-2')}
              onClick={() => onTabChange(entry)}
            >
              {tabLabel(entry)}
              {entry === 'highlights' && highlights.length ? (
                <span className="tabular-nums text-muted-foreground">{highlights.length}</span>
              ) : null}
            </button>
          ))}
        </ResearchSegmentedTrack>
      </div>
      {inPanel ? (
        <ResearchLibraryReadingActions
          language={language}
          onLanguageChange={onLanguageChange}
          onRequest={onRequest}
        />
      ) : null}
      {shownTab === 'overview' ? (
        <PaperOverview key={paper.id} paper={paper} onEdit={onEdit} onRemoved={onRemoved} />
      ) : null}
      {shownTab === 'highlights' ? (
        <ResearchLibraryHighlights
          highlights={highlights}
          onNavigate={onNavigate}
          onExplain={(highlight) =>
            onRequest({
              kind: 'explain',
              selection: {
                text: highlight.text,
                pageNumber: highlight.pageNumber,
                anchor: { x: 0, y: 0 }
              }
            })
          }
        />
      ) : null}
      {/* Why: the chat stays mounted so switching tabs never drops a streaming reply. */}
      {inPanel ? null : (
        <ResearchAgentChatPane
          workspaceId={scope.workspaceId}
          hostId={scope.hostId}
          boundSessionId={boundSessionId}
          home={{ kind: 'library' }}
          title={translate('research.library.panel.readingAgent', 'Reading agent')}
          sessionLabel={translate('research.library.panel.readingAgentChat', 'Reading agent chat')}
          emptyHint={translate(
            'research.library.panel.readingEmptyHint',
            'Start a reading chat, or select text in the PDF and choose Explain.'
          )}
          visible={tab === 'agent'}
          className="research-pane-in flex-1"
          onBind={(sessionId) => bindReadingSession(scope, sessionId)}
          onLaunch={(agent: TuiAgent) => launchReadingChat(scope, agent)}
          toolbar={
            <ResearchLibraryReadingActions
              language={language}
              onLanguageChange={onLanguageChange}
              onRequest={onRequest}
            />
          }
        />
      )}
    </aside>
  )
}
