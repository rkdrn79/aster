import { useState } from 'react'
import { Check, Copy, MessageSquareText, Server } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import type { PhoneInboxHostApi } from './phone-inbox-host-api'
import type { PhoneInboxEntry } from './phone-inbox-model'
import { PhoneInboxActions } from './PhoneInboxSheetKit'
import { usePhoneInboxChat } from './use-phone-inbox-chat'

/**
 * "Ask the agent" and "Reply in the chat": opens the item's workspace chat with the reply waiting
 * in its composer (or the New agent form, when no chat is open). An item on a server this phone is
 * not driving cannot open a chat here; it offers to switch to that server, and keeps the reply to
 * copy.
 */
export function PhoneInboxChatAction({
  entry,
  prompt,
  label,
  busy,
  api,
  variant = 'outline'
}: {
  entry: PhoneInboxEntry
  /** What the agent is asked, in English; it is not shown, only placed in the composer. */
  prompt: string
  label: string
  busy: boolean
  api?: PhoneInboxHostApi
  variant?: 'default' | 'outline'
}): React.JSX.Element {
  useTranslation()
  const chat = usePhoneInboxChat(entry, api)
  const [copied, setCopied] = useState(false)
  if (chat.route.kind === 'other-server') {
    const server = chat.route.hostName
    return (
      <div className="space-y-3" data-phone-inbox-other-server="">
        <p className="text-[13px] leading-snug text-muted-foreground">
          {translate(
            'web.phoneInbox.chat.otherServer',
            'This is on {{server}}, which this phone is not using right now.',
            { server }
          )}
        </p>
        <PhoneInboxActions busy={busy}>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              void navigator.clipboard?.writeText(prompt).then(() => setCopied(true))
            }}
          >
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
            {copied
              ? translate('web.phoneInbox.chat.copied', 'Copied')
              : translate('web.phoneInbox.chat.copyReply', 'Copy the reply')}
          </Button>
          <Button disabled={busy} onClick={chat.switchToServer}>
            <Server aria-hidden />
            {translate('web.phoneInbox.chat.openOn', 'Open on {{server}}', { server })}
          </Button>
        </PhoneInboxActions>
      </div>
    )
  }
  return (
    <Button
      className="h-11 w-full"
      variant={variant}
      disabled={busy}
      onClick={() => chat.open(prompt)}
    >
      <MessageSquareText aria-hidden />
      {label}
    </Button>
  )
}
