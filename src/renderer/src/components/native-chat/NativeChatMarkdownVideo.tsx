import { useContext, useEffect, useState } from 'react'
import { InlineVideo } from '@/components/editor/InlineVideo'
import { useRuntimeMediaUrl } from '@/components/editor/use-runtime-media-url'
import { chatImageAccess } from '@/lib/local-file-access'
import { basename } from '@/lib/path'
import { translate } from '@/i18n/i18n'
import {
  createNativeChatFileHref,
  routeNativeChatHref
} from '../../../../shared/native-chat-href-routing'
import {
  NativeChatMarkdownImageOwnerContext,
  nativeChatMarkdownFileLinkContext
} from './native-chat-markdown-image-owner'
import { resolveNativeChatFileLink } from './native-chat-file-link'
import { observeTranscriptVisibility } from './NativeChatTranscriptChrome'

const VIDEO_ACCESS = chatImageAccess()

/**
 * A video a chat names, as `![demo](clip.mp4)` or the target of `[demo](clip.mp4)`. A web address
 * plays from its own URL; a workspace file streams through orca-media, from this machine or from the
 * paired server that owns the chat. The player loads once the row is near the viewport.
 */
export function NativeChatMarkdownVideo({
  src,
  label
}: {
  src: string
  label?: string
}): React.JSX.Element {
  const owner = useContext(NativeChatMarkdownImageOwnerContext)
  const [element, setElement] = useState<HTMLSpanElement | null>(null)
  const [near, setNear] = useState(false)
  const [failedUrl, setFailedUrl] = useState<string>()
  const visible = owner?.isVisible ?? true
  useEffect(() => (element ? observeTranscriptVisibility(element, setNear) : undefined), [element])

  const fileLinkContext = nativeChatMarkdownFileLinkContext(owner)
  const route = routeNativeChatHref(src)
  const href = route.kind === 'file' ? createNativeChatFileHref(route.pathText, 'literal') : src
  const target = /^https?:/i.test(src) ? null : resolveNativeChatFileLink(href, fileLinkContext)
  const web = /^https?:/i.test(src)
  const media = useRuntimeMediaUrl(
    target?.absolutePath ?? null,
    owner?.runtimeContext ?? null,
    VIDEO_ACCESS,
    visible && near && !web && target !== null
  )
  const title =
    label?.trim() ||
    (target ? basename(target.absolutePath) : '') ||
    translate('components.native-chat.video.label', 'Video')
  const playableUrl = web ? src : media.status === 'ready' ? media.url : null
  const failed =
    (!web && target === null) ||
    media.status === 'failed' ||
    (playableUrl !== null && playableUrl === failedUrl)
  return (
    <span ref={setElement} className="my-1 block max-w-full" data-native-chat-video="">
      {failed ? (
        <span role="status" className="text-sm text-muted-foreground">
          {translate('components.native-chat.video.unavailable', 'Video unavailable')}
        </span>
      ) : playableUrl && visible && near ? (
        <InlineVideo
          src={playableUrl}
          label={title}
          visible={visible}
          onError={() => setFailedUrl(playableUrl)}
        />
      ) : (
        <span
          aria-hidden="true"
          className="block aspect-video w-80 max-w-full rounded-lg bg-muted/40 outline outline-1 outline-border/70"
        />
      )}
    </span>
  )
}
