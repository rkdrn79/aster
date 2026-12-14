import { useState } from 'react'
import { translate } from '@/i18n/i18n'
import { basename } from '@/lib/path'
import type { LocalFileAccess } from '../../../../shared/local-file-access'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { InlineVideo } from './InlineVideo'
import { resolveImageAbsolutePath } from './markdown-preview-links'
import { useRuntimeMediaUrl } from './use-runtime-media-url'

/** `![demo](clip.mp4)` in a Markdown preview: the document's own folder, local or on its paired server. */
export function MarkdownPreviewVideo({
  src,
  label,
  filePath,
  runtimeContext,
  access
}: {
  src: string
  label?: string
  filePath: string
  /** `null`: the owner is unresolved, so nothing is read. */
  runtimeContext:
    | (Omit<RuntimeFileOperationArgs, 'connectionId'> & { connectionId?: string | null })
    | null
    | undefined
  access: LocalFileAccess
}): React.JSX.Element {
  const [failedUrl, setFailedUrl] = useState<string>()
  const web = /^https?:\/\//i.test(src)
  const absolutePath = web ? null : resolveImageAbsolutePath(src, filePath)
  const media = useRuntimeMediaUrl(
    absolutePath,
    // Why plain local when undefined: a document without a routed owner is a file on this machine.
    runtimeContext === undefined
      ? { target: { kind: 'local' }, worktreeId: null, worktreePath: null }
      : runtimeContext,
    access,
    !web && runtimeContext !== null
  )
  const url = web ? src : media.status === 'ready' ? media.url : null
  const title = label?.trim() || basename(absolutePath ?? src)
  if (media.status === 'failed' || (url !== null && url === failedUrl)) {
    return (
      <span role="status" className="text-sm text-muted-foreground">
        {translate('components.native-chat.video.unavailable', 'Video unavailable')}
      </span>
    )
  }
  return url ? (
    <InlineVideo src={url} label={title} onError={() => setFailedUrl(url)} />
  ) : (
    <span
      aria-hidden="true"
      className="block aspect-video w-80 max-w-full rounded-lg bg-muted/40 outline outline-1 outline-border/70"
    />
  )
}
