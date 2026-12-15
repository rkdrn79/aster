import { ChevronDown, Languages } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  READING_LANGUAGES,
  readingLanguageInfo,
  type ReadingLanguageId
} from './research-reading-language'
import type { RebuttalTranslationView } from './research-rebuttal-translation-view'

/**
 * The reading language (the same setting as the Library's), whether translations show, and a
 * way to have the outdated ones redone. English shows no translations, so only the picker.
 */
export function ResearchRebuttalLanguageMenu({
  language,
  onLanguageChange,
  view,
  onViewChange,
  todo,
  agentBusy,
  readOnly,
  onTranslate,
  compact = false
}: {
  language: ReadingLanguageId
  onLanguageChange: (language: ReadingLanguageId) => void
  view: RebuttalTranslationView
  onViewChange: (view: RebuttalTranslationView) => void
  /** Items with no current translation. */
  todo: number
  agentBusy: boolean
  readOnly: boolean
  onTranslate: () => void
  /** Only the icon (in a hub panel's tab bar); the language shows in its tooltip. */
  compact?: boolean
}): React.JSX.Element {
  const translating = language !== 'en'
  const label = translate('research.rebuttal.language.label', 'Reading language: {{language}}', {
    language: readingLanguageInfo(language).label
  })
  const toTranslate = translate(
    'research.rebuttal.language.toTranslate',
    '{{count}} to translate',
    {
      count: todo
    }
  )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? (
          <Button
            size="icon-bar"
            variant={translating ? 'secondary' : 'quiet'}
            aria-label={label}
            title={translating && todo ? `${label} · ${toTranslate}` : label}
          >
            <Languages aria-hidden />
          </Button>
        ) : (
          <Button size="xs" variant="ghost" aria-label={label}>
            <Languages aria-hidden />
            {readingLanguageInfo(language).label}
            {translating && view === 'original' ? (
              <span className="text-muted-foreground">
                · {translate('research.rebuttal.language.originalOnlyChip', 'original only')}
              </span>
            ) : translating && todo ? (
              <span className="text-muted-foreground">· {toTranslate}</span>
            ) : null}
            <ChevronDown aria-hidden />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>
          {translate('research.rebuttal.language.heading', 'Reading language')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={language}
          onValueChange={(value) => {
            const next = READING_LANGUAGES.find((entry) => entry.id === value)
            if (next) {
              onLanguageChange(next.id)
            }
          }}
        >
          {READING_LANGUAGES.map((entry) => (
            <DropdownMenuRadioItem key={entry.id} value={entry.id}>
              {entry.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        {translating ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>
              {translate('research.rebuttal.language.show', 'Show')}
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={view}
              onValueChange={(value) => onViewChange(value === 'original' ? 'original' : 'both')}
            >
              <DropdownMenuRadioItem value="both">
                {translate('research.rebuttal.language.both', 'Original and translation')}
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="original">
                {translate('research.rebuttal.language.originalOnly', 'Original only')}
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!todo || agentBusy || readOnly} onSelect={onTranslate}>
              <Languages aria-hidden />
              {todo
                ? translate(
                    'research.rebuttal.language.translateNow',
                    'Translate {{count}} items now',
                    {
                      count: todo,
                      defaultValue_one: 'Translate {{count}} item now'
                    }
                  )
                : translate('research.rebuttal.language.allTranslated', 'Everything is translated')}
            </DropdownMenuItem>
            <p className="px-2 pt-1 pb-2 text-2xs leading-4 text-muted-foreground">
              {translate(
                'research.rebuttal.language.note',
                'The Rebuttal agent translates replies as it writes them, and the rest once it is idle and you have stopped typing. Same setting as the Library.'
              )}
            </p>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
