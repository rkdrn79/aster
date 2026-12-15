import { useState } from 'react'
import { toast } from 'sonner'
import { Download, MessageSquare } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { extractIpcErrorMessage } from '@/lib/ipc-error'
import { cn } from '@/lib/utils'
import type { ArxivPaperMetadata, LibraryPaper } from '../../../../shared/research/research-library'
import type { DoiPaperMetadata } from '../../../../shared/research/research-library-doi'
import { updateLibraryPaper } from './research-library-paper-records'
import { openResearchChatHere } from './research-chat-branch-run'

type FieldChange = { value: string } | { error: string }

type InlineFieldName = 'title' | 'authors' | 'year'

/** What a field is called on screen, to edit it, and when saving it fails. */
function inlineFieldText(field: InlineFieldName): { label: string; edit: string; failed: string } {
  switch (field) {
    case 'title':
      return {
        label: translate('research.library.header.title', 'Title'),
        edit: translate('research.library.header.editTitle', 'Edit title'),
        failed: translate('research.library.header.titleFailed', 'Title was not saved')
      }
    case 'authors':
      return {
        label: translate('research.library.header.authors', 'Authors'),
        edit: translate('research.library.header.editAuthors', 'Edit authors'),
        failed: translate('research.library.header.authorsFailed', 'Authors was not saved')
      }
    case 'year':
      return {
        label: translate('research.library.header.year', 'Year'),
        edit: translate('research.library.header.editYear', 'Edit year'),
        failed: translate('research.library.header.yearFailed', 'Year was not saved')
      }
  }
}

/** Click to edit; Enter or leaving the field saves, Escape keeps the old value. */
function InlineField({
  field,
  value,
  placeholder,
  className,
  wrapperClassName,
  parse,
  onSave
}: {
  field: InlineFieldName
  value: string
  placeholder: string
  className?: string
  /** Width of the field while editing; the Input keeps its own look. */
  wrapperClassName?: string
  parse: (raw: string) => FieldChange
  onSave: (value: string) => Promise<void>
}): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const text = inlineFieldText(field)

  async function commit(raw: string): Promise<void> {
    const change = parse(raw.trim())
    if ('error' in change) {
      toast.error(change.error)
      return
    }
    setDraft(null)
    if (change.value !== value) {
      await onSave(change.value).catch((cause: unknown) =>
        toast.error(text.failed, { description: String(cause) })
      )
    }
  }

  if (draft === null) {
    return (
      <button
        type="button"
        aria-label={text.edit}
        className={cn(
          '-mx-1 rounded-sm px-1 text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring',
          className
        )}
        onClick={() => setDraft(value)}
      >
        {value || <span className="text-muted-foreground">{placeholder}</span>}
      </button>
    )
  }
  return (
    <div className={wrapperClassName}>
      <Input
        autoFocus
        aria-label={text.label}
        value={draft}
        placeholder={placeholder}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit(draft)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void commit(draft)
          } else if (event.key === 'Escape') {
            event.preventDefault()
            setDraft(null)
          }
        }}
      />
    </div>
  )
}

function fromArxiv(paper: LibraryPaper, metadata: ArxivPaperMetadata): LibraryPaper {
  const authors = metadata.authors.join(', ').slice(0, 2000)
  return {
    ...paper,
    title: metadata.title.slice(0, 500),
    ...(authors ? { authors } : {}),
    ...(metadata.year ? { year: metadata.year } : {}),
    ...(metadata.journalRef ? { venue: metadata.journalRef.slice(0, 200) } : {}),
    ...(metadata.abstract ? { abstract: metadata.abstract.slice(0, 20_000) } : {}),
    arxivId: metadata.arxivId,
    ...(metadata.doi ? { doi: metadata.doi } : {}),
    externalUrl: paper.externalUrl ?? metadata.absUrl,
    tags: paper.tags.length || !metadata.primaryCategory ? paper.tags : [metadata.primaryCategory]
  }
}

function fromDoi(paper: LibraryPaper, metadata: DoiPaperMetadata): LibraryPaper {
  const authors = metadata.authors.join(', ').slice(0, 2000)
  return {
    ...paper,
    title: metadata.title.slice(0, 500),
    ...(authors ? { authors } : {}),
    ...(metadata.year ? { year: metadata.year } : {}),
    ...(metadata.venue ? { venue: metadata.venue.slice(0, 200) } : {}),
    ...(metadata.abstract ? { abstract: metadata.abstract.slice(0, 20_000) } : {}),
    doi: metadata.doi,
    ...(paper.externalUrl || !metadata.url ? {} : { externalUrl: metadata.url })
  }
}

/** Fills citation details from the arXiv ID or DOI found in the PDF, only when the user asks. */
function FillDetailsButton({ paper }: { paper: LibraryPaper }): React.JSX.Element | null {
  const [busy, setBusy] = useState(false)
  const lookupDoi = window.api.researchLibrary?.lookupDoi
  const source = paper.arxivId ? 'arXiv' : paper.doi && lookupDoi ? 'DOI' : null
  if (!source || (paper.authors && paper.abstract)) {
    return null
  }

  async function fill(): Promise<void> {
    setBusy(true)
    try {
      if (paper.arxivId) {
        const metadata = await window.api.researchLibrary.lookupArxiv({ reference: paper.arxivId })
        await updateLibraryPaper(paper.id, (current) => fromArxiv(current, metadata))
      } else if (paper.doi && lookupDoi) {
        const metadata = await lookupDoi({ reference: paper.doi })
        await updateLibraryPaper(paper.id, (current) => fromDoi(current, metadata))
      }
      toast.success(
        source === 'arXiv'
          ? translate('research.library.header.filledArxiv', 'Details filled from arXiv')
          : translate('research.library.header.filledDoi', 'Details filled from DOI')
      )
    } catch (cause) {
      toast.error(
        source === 'arXiv'
          ? translate(
              'research.library.header.fillArxivFailed',
              'Details were not filled from arXiv'
            )
          : translate('research.library.header.fillDoiFailed', 'Details were not filled from DOI'),
        {
          description: extractIpcErrorMessage(
            cause,
            translate('research.library.header.lookupFailed', 'The lookup failed.')
          )
        }
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button size="xs" variant="outline" disabled={busy} onClick={() => void fill()}>
      <Download aria-hidden />
      {busy
        ? translate('research.library.header.filling', 'Filling…')
        : source === 'arXiv'
          ? translate('research.library.header.fillArxiv', 'Fill from arXiv')
          : translate('research.library.header.fillDoi', 'Fill from DOI')}
    </Button>
  )
}

function parseYear(raw: string): FieldChange {
  if (!raw) {
    return { value: '' }
  }
  const year = Number(raw)
  return /^\d{4}$/.test(raw) && year >= 1000
    ? { value: raw }
    : { error: translate('research.library.header.yearInvalid', 'Enter a four-digit year.') }
}

const AGENT_NAMES: Record<string, string> = { 'claude-code': 'Claude', codex: 'Codex' }

/** "From chat Baselines" (opens the chat), or which agent asked for the paper and why. */
function PaperOrigin({ paper }: { paper: LibraryPaper }): React.JSX.Element | null {
  const origin = paper.origin
  if (!origin) {
    return null
  }
  const agent = origin.agent ? (AGENT_NAMES[origin.agent] ?? origin.agent) : null
  const sessionId = origin.sessionId
  const chatLabel = translate('research.library.header.fromChat', 'From chat {{title}}', {
    title: origin.chatTitle ?? translate('research.library.header.conversation', 'conversation')
  })
  return (
    <p className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
      <MessageSquare className="size-3 shrink-0" aria-hidden />
      {origin.kind === 'chat' && sessionId ? (
        <button
          type="button"
          className="max-w-full truncate rounded-sm text-left hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          title={translate(
            'research.library.header.openChat',
            'Open the chat this paper came from'
          )}
          onClick={() => {
            if (!openResearchChatHere(paper.scope, sessionId)) {
              toast.message(
                translate(
                  'research.library.header.chatGone',
                  'That chat is not open in this project anymore'
                )
              )
            }
          }}
        >
          {chatLabel}
        </button>
      ) : (
        <span>
          {agent
            ? translate('research.library.header.askedForBy', 'Asked for by {{agent}}', { agent })
            : translate('research.library.header.addedByAgent', 'Added by an agent')}
        </span>
      )}
      {origin.kind === 'chat' && agent ? (
        <span>
          · {translate('research.library.header.askedBy', 'asked by {{agent}}', { agent })}
        </span>
      ) : null}
      {origin.note ? <span>· {origin.note}</span> : null}
    </p>
  )
}

export function ResearchLibraryPaperHeader({ paper }: { paper: LibraryPaper }): React.JSX.Element {
  const save = (change: (current: LibraryPaper) => LibraryPaper): Promise<void> =>
    updateLibraryPaper(paper.id, change)
  const eyebrow = [paper.arxivId ? `arXiv:${paper.arxivId}` : null, paper.venue]
    .filter(Boolean)
    .join(' · ')
  return (
    <header className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">
        {eyebrow || translate('research.library.header.reference', 'Reference')}
      </p>
      <InlineField
        field="title"
        value={paper.title}
        placeholder={translate('research.library.header.titlePlaceholder', 'Add a title')}
        className="block w-full text-base font-medium leading-snug"
        wrapperClassName="w-full"
        parse={(raw) =>
          raw
            ? { value: raw.slice(0, 500) }
            : {
                error: translate('research.library.header.titleRequired', 'A paper needs a title.')
              }
        }
        onSave={(title) => save((current) => ({ ...current, title }))}
      />
      <div className="flex min-w-0 items-baseline gap-2 text-xs">
        <InlineField
          field="authors"
          value={paper.authors ?? ''}
          placeholder={translate('research.library.header.authorsPlaceholder', 'Add authors')}
          className="min-w-0 flex-1 truncate"
          wrapperClassName="min-w-0 flex-1"
          parse={(raw) => ({ value: raw.slice(0, 2000) })}
          onSave={(authors) => save((current) => ({ ...current, authors: authors || undefined }))}
        />
        <InlineField
          field="year"
          value={paper.year ? String(paper.year) : ''}
          placeholder={translate('research.library.header.year', 'Year')}
          className="shrink-0 tabular-nums text-muted-foreground"
          wrapperClassName="w-20 shrink-0"
          parse={parseYear}
          onSave={(year) =>
            save((current) => ({ ...current, year: year ? Number(year) : undefined }))
          }
        />
      </div>
      <PaperOrigin paper={paper} />
      {paper.tags.length ? (
        <div className="flex flex-wrap gap-1 pt-1">
          {paper.tags.map((tag) => (
            <Badge key={tag} variant="secondary">
              {tag}
            </Badge>
          ))}
        </div>
      ) : null}
      <div className="pt-1 empty:hidden">
        <FillDetailsButton paper={paper} />
      </div>
    </header>
  )
}
