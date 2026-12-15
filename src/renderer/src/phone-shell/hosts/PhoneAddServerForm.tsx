import { useState } from 'react'
import { LoaderCircle, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { addPairedHost } from '@/web/web-paired-hosts'

/** Pairs one more server from its pairing link; the servers already paired stay as they are. */
export function PhoneAddServerForm({
  onAdded
}: {
  onAdded: (result: { name: string; reloadNeeded: boolean }) => void
}): React.JSX.Element {
  useTranslation()
  const [link, setLink] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function pair(): Promise<void> {
    if (busy || !link.trim()) {
      return
    }
    setBusy(true)
    setError(null)
    const result = await addPairedHost({ name, pairingCode: link })
    setBusy(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setLink('')
    setName('')
    onAdded({ name: result.host.name, reloadNeeded: result.reloadNeeded })
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        void pair()
      }}
    >
      <div className="space-y-1.5">
        <label htmlFor="phone-add-server-link" className="block text-[13px] text-muted-foreground">
          {translate('web.phoneHosts.linkLabel', 'Pairing link')}
        </label>
        <Input
          id="phone-add-server-link"
          className="h-11"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder={translate(
            'web.phoneHosts.linkPlaceholder',
            'https://…/web-index.html#pairing=…'
          )}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="phone-add-server-name" className="block text-[13px] text-muted-foreground">
          {translate('web.phoneHosts.nameLabel', 'Name on this phone (optional)')}
        </label>
        <Input
          id="phone-add-server-name"
          className="h-11"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={translate('web.phoneHosts.namePlaceholder', 'gpu-server')}
          autoComplete="off"
        />
      </div>
      {error ? (
        <p role="alert" className="text-[13px] leading-snug text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={busy || !link.trim()}>
        {busy ? (
          <LoaderCircle className="animate-spin motion-reduce:animate-none" aria-hidden />
        ) : (
          <Plus aria-hidden />
        )}
        {busy
          ? translate('web.phoneHosts.pairing', 'Pairing…')
          : translate('web.phoneHosts.pair', 'Pair this server')}
      </Button>
    </form>
  )
}
