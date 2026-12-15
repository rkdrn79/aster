import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'

const CLAMP_CHARS = 240

/** The proposal's rationale, clamped to a few lines until the person asks for the rest. */
export function PhoneInboxClampedText({ text }: { text: string }): React.JSX.Element {
  useTranslation()
  const [expanded, setExpanded] = useState(false)
  const long = text.length > CLAMP_CHARS
  return (
    <div>
      <p className={long && !expanded ? 'line-clamp-4' : undefined}>{text}</p>
      {long ? (
        <button
          type="button"
          className="-ml-3 flex h-11 items-center px-3 text-[13px] text-muted-foreground transition-colors active:text-foreground"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded
            ? translate('web.phoneInbox.showLess', 'Show less')
            : translate('web.phoneInbox.showAll', 'Show all')}
        </button>
      ) : null}
    </div>
  )
}
