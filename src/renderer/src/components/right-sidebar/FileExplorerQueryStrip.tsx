import React, { useRef } from 'react'
import { flushSync } from 'react-dom'
import { FileExplorerViewSwitch } from './FileExplorerViewSwitch'
import type { RightSidebarExplorerView } from '../../../../shared/ui-chrome-types'

type FileExplorerQueryStripProps = {
  view: RightSidebarExplorerView
  onSelectView: (view: RightSidebarExplorerView) => void
  /** The phone layout: only the name filter, on the page gutter. */
  phone?: boolean
  /** The view switch and the query share one row (a host with a bar of its own). */
  inline?: boolean
  children: React.ReactNode
}

export function FileExplorerQueryStrip({
  view,
  onSelectView,
  phone = false,
  inline = false,
  children
}: FileExplorerQueryStripProps): React.JSX.Element {
  const stripRef = useRef<HTMLDivElement>(null)
  const focusedQuery = (): HTMLInputElement | null =>
    stripRef.current?.querySelector<HTMLInputElement>('[data-explorer-query-input]:focus') ?? null

  const handleSelectView = (nextView: RightSidebarExplorerView): void => {
    if (!focusedQuery()) {
      onSelectView(nextView)
      return
    }

    // Commit visibility before focusing the other mounted query field.
    flushSync(() => onSelectView(nextView))
    stripRef.current
      ?.querySelector<HTMLInputElement>(`[data-explorer-query-input="${nextView}"]`)
      ?.focus({ preventScroll: true })
  }

  return (
    <div
      ref={stripRef}
      className={
        phone
          ? 'border-b border-border px-4 pt-1 pb-3'
          : inline
            ? 'border-b border-border px-2 py-1.5'
            : 'border-b border-border px-2 py-2'
      }
      onPointerDownCapture={(event) => {
        if (
          event.button === 0 &&
          event.target instanceof Element &&
          event.target.closest('[data-slot="toggle-group"]') &&
          focusedQuery()
        ) {
          event.preventDefault()
        }
      }}
    >
      {inline ? (
        <div className="flex items-start gap-2">
          <div className="shrink-0">
            <FileExplorerViewSwitch view={view} onSelectView={handleSelectView} />
          </div>
          <div className="min-w-0 flex-1">{children}</div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {phone ? null : <FileExplorerViewSwitch view={view} onSelectView={handleSelectView} />}
          {children}
        </div>
      )}
    </div>
  )
}
