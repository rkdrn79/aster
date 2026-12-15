import { useState } from 'react'
import { PenLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Textarea } from '@/components/ui/textarea'
import { translate } from '@/i18n/i18n'

/** What the agent is told stays English; only the chip's label follows the UI language. */
function quickInstructions(): readonly { text: string; label: string }[] {
  return [
    {
      text: 'Make it shorter',
      label: translate('research.rebuttal.revise.shorter', 'Make it shorter')
    },
    {
      text: 'Lead with the number',
      label: translate('research.rebuttal.revise.number', 'Lead with the number')
    },
    { text: 'More direct', label: translate('research.rebuttal.revise.direct', 'More direct') },
    { text: 'Softer tone', label: translate('research.rebuttal.revise.softer', 'Softer tone') }
  ]
}

type Props = {
  /** The selected passage, or null for the whole reply. */
  passage: string | null
  disabled: boolean
  /** Resolves to an error message, or null once the agent has the request. */
  onRevise: (passage: string | null, instruction: string) => Promise<string | null>
}

/** Asks the author-side agent to revise a selected passage, or the whole reply. */
export function ResearchRebuttalReviseButton({
  passage,
  disabled,
  onRevise
}: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [instruction, setInstruction] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [held, setHeld] = useState<string | null>(null)
  const target = open ? held : passage

  async function send(text: string): Promise<void> {
    const value = text.trim()
    if (!value || sending) {
      return
    }
    setSending(true)
    setError(null)
    const failure = await onRevise(target, value)
    setSending(false)
    if (failure) {
      setError(failure)
      return
    }
    setInstruction('')
    setOpen(false)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        // Why held: focus moving into the popover clears the textarea's selection.
        if (next) {
          setHeld(passage)
        }
        setOpen(next)
      }}
    >
      <PopoverTrigger asChild>
        <Button size="xs" variant="ghost" disabled={disabled}>
          <PenLine aria-hidden />
          {passage
            ? translate('research.rebuttal.revise.selection', 'Revise selection')
            : translate('research.rebuttal.revise.button', 'Revise')}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80">
        <div className="space-y-2">
          <p className="text-xs font-medium">
            {target
              ? translate('research.rebuttal.revise.titlePassage', 'Revise the selected passage')
              : translate('research.rebuttal.revise.titleReply', 'Revise this reply')}
          </p>
          {target ? (
            <blockquote className="scrollbar-sleek max-h-24 overflow-auto rounded-sm border-l-2 border-border bg-muted/40 p-2 text-xs whitespace-pre-wrap">
              {target}
            </blockquote>
          ) : null}
          <div className="flex flex-wrap gap-1">
            {quickInstructions().map((quick) => (
              <Button
                key={quick.text}
                size="xs"
                variant="outline"
                disabled={sending}
                onClick={() => void send(quick.text)}
              >
                {quick.label}
              </Button>
            ))}
          </div>
          <Textarea
            value={instruction}
            rows={2}
            autoFocus
            placeholder={translate(
              'research.rebuttal.revise.placeholder',
              'Or say what should change…'
            )}
            disabled={sending}
            onChange={(event) => setInstruction(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                void send(instruction)
              }
            }}
          />
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <span className="text-2xs text-muted-foreground">
              {translate(
                'research.rebuttal.revise.noInvent',
                'The agent never invents numbers or citations'
              )}
            </span>
            <Button
              size="xs"
              disabled={sending || !instruction.trim()}
              onClick={() => void send(instruction)}
            >
              {sending
                ? translate('research.rebuttal.turn.sending', 'Sending…')
                : translate('research.rebuttal.revise.send', 'Send')}
            </Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
