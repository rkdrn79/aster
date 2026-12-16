import { useState } from 'react'
import { Image, MessageSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { phoneFigureAgentPrompt } from './phone-figures'
import { usePhoneNavigation } from './phone-navigation-store'
import { useHostImage } from './PhoneHostImage'
import { PhoneEmptyState } from './PhoneListLayout'
import { PhoneShareImageButton } from './PhoneShareImageButton'
import { PhoneZoomableImage } from './PhoneZoomableImage'
import { usePhoneFigureLists, usePhoneProjectOwner } from './use-phone-figures'
import { translate } from '@/i18n/i18n'

/** One figure full screen (pinch to zoom), and a request for the Figure agent about it. */
export function PhoneFigureScreen({
  worktreeId,
  slug,
  path
}: {
  worktreeId: string
  slug: string
  path: string
}): React.JSX.Element {
  const read = usePhoneFigureLists((state) => state.byWorktreeId[worktreeId])
  const project = read?.status === 'ready' ? read.project : null
  const figure = project?.figures.find((entry) => entry.slug === slug) ?? null
  const image = useHostImage(worktreeId, path || null, figure?.version)
  const owner = usePhoneProjectOwner(worktreeId)
  const push = usePhoneNavigation((state) => state.push)
  const [request, setRequest] = useState('')
  const ask = (): void => {
    if (!figure || !project || !owner || !request.trim()) {
      return
    }
    push({
      kind: 'new-agent',
      worktreeId,
      title: translate('web.phone.figure.agentTitle', 'Figure agent'),
      prompt: phoneFigureAgentPrompt(owner.workspacePath, project, figure, request)
    })
    setRequest('')
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative flex min-h-0 flex-1 border-b border-border bg-white">
        {!path ? (
          <PhoneEmptyState
            icon={Image}
            title={translate('web.phone.figure.notExported', 'Not exported yet')}
          >
            {translate(
              'web.phone.figure.notExportedHint',
              'Open it once in the desktop app, or ask the agent to render it.'
            )}
          </PhoneEmptyState>
        ) : image.status === 'ready' ? (
          <>
            <PhoneZoomableImage src={image.src} alt={slug} />
            <PhoneShareImageButton
              src={image.src}
              path={path}
              className="absolute top-2 right-2 bg-background/90 shadow-sm"
            />
          </>
        ) : (
          <p className="m-auto px-8 text-center text-[13px] text-muted-foreground">
            {image.status === 'error' ? image.message : translate('web.phone.loading', 'Loading…')}
          </p>
        )}
      </div>
      <div className="shrink-0 space-y-2 bg-background px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <Textarea
          value={request}
          onChange={(event) => setRequest(event.target.value)}
          placeholder={translate(
            'web.phone.figure.askPlaceholder',
            'Ask the Figure agent to change this figure'
          )}
          aria-label={translate('web.phone.figure.askLabel', 'Request for the Figure agent')}
          rows={2}
          className="min-h-16"
        />
        <Button
          className="h-11 w-full"
          disabled={!figure || !owner || !request.trim()}
          onClick={ask}
        >
          <MessageSquare aria-hidden />
          {translate('web.phone.figure.continue', 'Continue with an agent')}
        </Button>
      </div>
    </div>
  )
}
