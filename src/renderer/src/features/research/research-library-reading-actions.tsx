import { useState } from 'react'
import { BookCheck, Ellipsis, FileSearch, Scale, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ReadingRequest } from './research-library-reading-agent'
import { READING_LANGUAGES, type ReadingLanguageId } from './research-reading-language'
import { ResearchChip } from './research-chip'

type QuickRequest = 'summarize' | 'relate' | 'critique'

// Same one-row treatment as the Experiment agent: the rest fold into "⋯" on a narrow panel.
const QUICK_REQUESTS: { kind: QuickRequest; Icon: LucideIcon }[] = [
  { kind: 'summarize', Icon: FileSearch },
  { kind: 'relate', Icon: BookCheck },
  { kind: 'critique', Icon: Scale }
]

function quickRequestLabel(kind: QuickRequest): string {
  switch (kind) {
    case 'summarize':
      return translate('research.library.reading.summarize', 'Summarize')
    case 'relate':
      return translate('research.library.reading.relate', 'Relate to project')
    case 'critique':
      return translate('research.library.reading.critique', 'Critique')
  }
}
const INLINE_QUICK_REQUESTS = 1

/** The Reading agent's quick requests and answer language, above its chat. */
export function ResearchLibraryReadingActions({
  language,
  onLanguageChange,
  onRequest
}: {
  language: ReadingLanguageId
  onLanguageChange: (language: ReadingLanguageId) => void
  onRequest: (request: ReadingRequest) => Promise<string | null>
}): React.JSX.Element {
  const [quickError, setQuickError] = useState<string | null>(null)
  const [quickBusy, setQuickBusy] = useState(false)

  async function quick(kind: QuickRequest): Promise<void> {
    if (quickBusy) {
      return
    }
    setQuickBusy(true)
    setQuickError(null)
    try {
      setQuickError(await onRequest({ kind }))
    } finally {
      setQuickBusy(false)
    }
  }

  return (
    <div className="shrink-0 space-y-2 border-b border-border px-3 py-3">
      <div
        role="group"
        aria-label={translate('research.library.reading.ask', 'Ask the reading agent')}
        className="@container flex items-center gap-2 overflow-hidden"
      >
        {QUICK_REQUESTS.map(({ kind, Icon }, index) => (
          <ResearchChip
            key={kind}
            disabled={quickBusy}
            className={cn(index >= INLINE_QUICK_REQUESTS && 'hidden @md:inline-flex')}
            onClick={() => void quick(kind)}
          >
            <Icon aria-hidden />
            {quickRequestLabel(kind)}
          </ResearchChip>
        ))}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon-xs"
              variant="ghost"
              disabled={quickBusy}
              aria-label={translate('research.library.reading.more', 'More requests')}
              className="size-7 shrink-0 @md:hidden"
            >
              <Ellipsis aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {QUICK_REQUESTS.slice(INLINE_QUICK_REQUESTS).map(({ kind, Icon }) => (
              <DropdownMenuItem key={kind} onSelect={() => void quick(kind)}>
                <Icon aria-hidden />
                {quickRequestLabel(kind)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <select
          aria-label={translate('research.library.reading.language', 'Answer language')}
          className="ml-auto h-7 rounded-lg border border-border bg-background px-3 text-xs"
          value={language}
          onChange={(event) => {
            const next = READING_LANGUAGES.find((entry) => entry.id === event.target.value)
            if (next) {
              onLanguageChange(next.id)
            }
          }}
        >
          {READING_LANGUAGES.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.label}
            </option>
          ))}
        </select>
      </div>
      {quickError ? (
        <p role="alert" className="text-xs text-destructive">
          {quickError}
        </p>
      ) : null}
    </div>
  )
}
