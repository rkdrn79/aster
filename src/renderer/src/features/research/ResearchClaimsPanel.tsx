import { useEffect, useRef } from 'react'
import { ChevronRight, RefreshCw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import type { ResearchClaimsAuditResult } from '../../../../shared/research/research-harness-results'
import {
  claimNeedsAttention,
  claimsBySeverity,
  researchClaimsChipText,
  texNumberText
} from './research-claims-summary'
import { ClaimRow, type ClaimAction } from './ResearchClaimRow'
import { researchHostOfflineText } from './research-host-records'
import type { ResearchClaimsState } from './use-research-claims'

export type { ClaimAction }

/** `12 claims · 1 mismatch` in the Writing header, or `Claims` before the paper has one. */
export function ResearchClaimsChip({
  audit,
  open,
  onToggle
}: {
  audit: ResearchClaimsAuditResult | null
  open: boolean
  onToggle: () => void
}): React.JSX.Element {
  return (
    <Button
      size="xs"
      variant={open ? 'secondary' : 'ghost'}
      className="h-7"
      aria-pressed={open}
      title={translate('research.claims.toggle', "Show or hide the paper's claims")}
      onClick={onToggle}
    >
      {audit?.claims.some((claim) => claimNeedsAttention(claim.status)) ? (
        <span aria-hidden className="size-1.5 rounded-full bg-status-warning" />
      ) : null}
      <span className="tabular-nums">
        {(audit ? researchClaimsChipText(audit.summary) : null) ??
          translate('research.claims.label', 'Claims')}
      </span>
    </Button>
  )
}

/** The paper's numbers and the Runs behind them, in a drawer beside the Writing panes. */
export function ResearchClaimsPanel({
  claims,
  onOpenSource,
  onOpenRun,
  onClose,
  onUpdateText,
  onAskAgent,
  className
}: {
  claims: ResearchClaimsState
  onOpenSource: (file: string, line: number) => void
  /** Opens a claim's Run (`experiment/run`) in the Runs panel. */
  onOpenRun?: (runReference: string) => void
  onClose: () => void
  onUpdateText?: ClaimAction
  onAskAgent?: ClaimAction
  className?: string
}): React.JSX.Element {
  const { audit, scan } = claims
  const panelRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) {
        return
      }
      const target = event.target instanceof Element ? event.target : null
      // Why: Escape in the TeX editor or a dialog belongs to them unless focus is in the drawer.
      if (
        target?.closest('.monaco-editor, [role="dialog"], input, textarea') &&
        !panelRef.current?.contains(target)
      ) {
        return
      }
      onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])
  return (
    <aside
      ref={panelRef}
      aria-label={translate('research.claims.label', 'Claims')}
      className={cn(
        'research-panel-in-right flex min-h-0 min-w-0 flex-col bg-background text-foreground',
        className
      )}
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-border px-3 py-2">
        <h2 className="min-w-0 flex-1 truncate text-[13px] font-medium">
          {translate('research.claims.label', 'Claims')}
        </h2>
        {claims.available ? (
          <Button size="xs" variant="ghost" disabled={claims.checking} onClick={claims.recheck}>
            <RefreshCw aria-hidden className={cn(claims.checking && 'animate-spin')} />
            {translate('research.claims.recheck', 'Re-check')}
          </Button>
        ) : null}
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={translate('research.claims.close', 'Close claims')}
          title={translate('research.claims.close', 'Close claims')}
          onClick={onClose}
        >
          <X aria-hidden />
        </Button>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 space-y-4 overflow-auto p-2">
        {!claims.available ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {translate(
              'research.claims.noRuntime',
              'Claims are checked by Aster where the project lives; this server has no Aster runtime'
            )}
          </p>
        ) : null}
        {claims.offline ? (
          <p role="status" className="px-3 py-2 text-xs text-muted-foreground">
            {researchHostOfflineText()}
          </p>
        ) : null}
        {claims.error ? (
          <p role="alert" className="px-3 py-2 text-xs text-destructive">
            {claims.error}
          </p>
        ) : null}
        {audit && audit.claims.length ? (
          <ul className="space-y-1">
            {claimsBySeverity(audit.claims).map((claim) => (
              <ClaimRow
                key={claim.id}
                claim={claim}
                onOpen={onOpenSource}
                onOpenRun={onOpenRun}
                onUpdateText={onUpdateText}
                onAskAgent={onAskAgent}
                onDone={claims.recheck}
              />
            ))}
          </ul>
        ) : audit ? (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            {translate('research.claims.none', 'No claims recorded yet')}
          </p>
        ) : null}
        {claims.available ? (
          <div className="border-t border-border pt-2">
            <Collapsible>
              <CollapsibleTrigger variant="row">
                <span className="flex items-center gap-2 px-3 text-xs">
                  <ChevronRight
                    aria-hidden
                    className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-90"
                  />
                  {translate('research.claims.unbacked', 'Unbacked numbers')}
                </span>
                {scan ? (
                  <span className="px-3 text-xs font-normal text-muted-foreground">
                    {scan.unbacked.length}
                  </span>
                ) : null}
              </CollapsibleTrigger>
              <CollapsibleContent>
                {claims.scanError ? (
                  <p className="px-3 py-2 text-xs text-destructive">{claims.scanError}</p>
                ) : scan && scan.unbacked.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">
                    {translate(
                      'research.claims.allBacked',
                      'Every result number in the paper has a claim'
                    )}
                  </p>
                ) : (
                  <ul className="space-y-0.5 pt-1">
                    {scan?.unbacked.map((item) => (
                      <li key={`${item.file}:${item.line}:${item.text}`}>
                        <button
                          type="button"
                          title={translate('research.claims.showInTex', 'Show in TeX source')}
                          className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 rounded-md px-3 py-1 text-left text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                          onClick={() => onOpenSource(item.file, item.line)}
                        >
                          <span className="font-mono">{texNumberText(item.text)}</span>
                          <span className="truncate text-muted-foreground">
                            {texNumberText(item.context)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </CollapsibleContent>
            </Collapsible>
          </div>
        ) : null}
      </div>
    </aside>
  )
}
