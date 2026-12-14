import { createContext, useContext, type ReactNode } from 'react'
import { PanelRight } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { AsterPanelLink } from '../../../../shared/aster-panel-link'

/**
 * Opens the panel a chat link names. The research layout provides it; elsewhere a panel link
 * reads as a plain label, since there is no dock to open it in.
 */
export const NativeChatPanelLinkContext = createContext<((link: AsterPanelLink) => void) | null>(
  null
)

function chipText(children: ReactNode, link: AsterPanelLink): ReactNode {
  const empty =
    children === null ||
    children === undefined ||
    (typeof children === 'string' && children.trim() === '') ||
    (Array.isArray(children) && children.length === 0)
  return empty ? (link.target ?? link.kind) : children
}

/** An agent's "open panel" link: a chip the person clicks; nothing opens until they do. */
export function NativeChatPanelLinkChip({
  link,
  children
}: {
  link: AsterPanelLink
  children?: ReactNode
}): React.JSX.Element {
  const open = useContext(NativeChatPanelLinkContext)
  const className =
    'mx-0.5 inline-flex max-w-full items-center gap-1 rounded-lg bg-foreground/6 px-1.5 py-0 align-baseline font-medium text-foreground'
  const content = (
    <>
      <PanelRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{chipText(children, link)}</span>
    </>
  )
  if (!open) {
    return (
      <span data-aster-panel-link={link.kind} className={className}>
        {content}
      </span>
    )
  }
  return (
    <button
      type="button"
      data-aster-panel-link={link.kind}
      title={translate('components.native-chat.panelLink.open', 'Open in a panel')}
      className={cn(
        className,
        'cursor-pointer transition-colors duration-(--duration-fast) ease-out-quint hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
      )}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        open(link)
      }}
    >
      {content}
    </button>
  )
}
