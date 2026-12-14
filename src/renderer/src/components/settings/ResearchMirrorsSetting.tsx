import { useEffect, useRef, useState } from 'react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import {
  loadResearchMirrors,
  researchMirrorCapsText,
  researchMirrorDateText,
  revokeResearchMirror,
  type ResearchMirrorOverview,
  type ResearchMirrorRow,
  type ResearchMirrorSource
} from '@/features/research/research-mirror-listing'
import { researchErrorText } from '@/features/research/research-error-text'
import { isListedRemoteServer } from '../../../../shared/runtime-environments'
import { Button } from '../ui/button'
import { SearchableSetting } from './SearchableSetting'
import { getResearchMirrorsSearchEntry } from './research-settings-search'

const KEY_FIELD = '\u0000'
const KEY_ROW = '\n'

function MirrorRow({
  row,
  onRevoked
}: {
  row: ResearchMirrorRow
  onRevoked: (left: string[]) => void
}): React.JSX.Element {
  const { mirror } = row
  const [confirming, setConfirming] = useState(false)
  const [revoking, setRevoking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const refocusTrigger = useRef(false)
  useEffect(() => {
    // Why: Cancel unmounts with focus on it, so keyboard focus goes back to the row's Revoke.
    if (!confirming && refocusTrigger.current) {
      refocusTrigger.current = false
      triggerRef.current?.focus()
    }
  }, [confirming])
  const home = mirror.home.label
  const target = mirror.target.label
  const caps = researchMirrorCapsText(mirror)
  const registered = translate('research.mirrors.registeredOn', 'Registered {{date}}', {
    date: researchMirrorDateText(mirror.createdAt)
  })

  const revoke = async (): Promise<void> => {
    setRevoking(true)
    setError(null)
    try {
      const { left } = await revokeResearchMirror(row)
      setConfirming(false)
      onRevoked(left)
    } catch (cause) {
      setError(researchErrorText(cause))
    } finally {
      setRevoking(false)
    }
  }

  return (
    <li className="px-3 py-2.5" data-mirror-id={mirror.id}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-[13px] font-medium text-foreground">
            {translate('research.mirrors.rowTitle', '{{project}} · {{home}} → {{target}}', {
              project: mirror.project.name,
              home,
              target
            })}
          </p>
          <p className="truncate font-mono text-xs text-muted-foreground" title={mirror.base}>
            {mirror.base}
          </p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {[caps, registered].filter(Boolean).join(' · ')}
          </p>
        </div>
        {confirming ? null : (
          <Button
            ref={triggerRef}
            size="xs"
            variant="ghost"
            className="shrink-0"
            aria-label={translate(
              'research.mirrors.revokeLabel',
              'Revoke the mirror on {{target}}',
              {
                target
              }
            )}
            onClick={() => setConfirming(true)}
          >
            {translate('research.mirrors.revoke', 'Revoke')}
          </Button>
        )}
      </div>
      {confirming ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg bg-muted/60 px-3 py-2 dark:bg-muted/45">
          <p className="min-w-0 flex-1 basis-64 text-xs">
            {translate(
              'research.mirrors.confirm',
              'Revoke? {{target}} stops accepting Runs from {{home}}. Runs already running there keep running; their results stop coming back.',
              { target, home }
            )}
          </p>
          <div className="flex shrink-0 items-center gap-1" aria-busy={revoking}>
            <Button
              size="xs"
              variant="ghost"
              disabled={revoking}
              onClick={() => {
                refocusTrigger.current = true
                setConfirming(false)
              }}
            >
              {translate('research.mirrors.cancel', 'Cancel')}
            </Button>
            <Button
              size="xs"
              variant="destructive"
              disabled={revoking}
              autoFocus
              onClick={() => void revoke()}
            >
              {translate('research.mirrors.revoke', 'Revoke')}
            </Button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  )
}

/** Settings, Research: the mirrors registered on this computer and the person's servers. */
export function ResearchMirrorsSetting(): React.JSX.Element {
  const entry = getResearchMirrorsSearchEntry()
  // Why a string: the catalog is re-sent often with the same servers; read again only when they change.
  const serversKey = useAppStore((state) =>
    state.runtimeEnvironments
      .filter(isListedRemoteServer)
      .map((environment) => `${environment.id}${KEY_FIELD}${environment.name}`)
      .join(KEY_ROW)
  )
  const [overview, setOverview] = useState<ResearchMirrorOverview | null>(null)
  const [reads, setReads] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    const sources: ResearchMirrorSource[] = [
      {
        key: 'local',
        name: translate('research.mirrors.thisComputer', 'This computer'),
        target: { kind: 'local' }
      },
      ...(serversKey ? serversKey.split(KEY_ROW) : []).map((row) => {
        const [id = '', name = id] = row.split(KEY_FIELD)
        return { key: id, name, target: { kind: 'environment' as const, environmentId: id } }
      })
    ]
    void loadResearchMirrors(sources).then((next) => live && setOverview(next))
    return () => {
      live = false
    }
  }, [serversKey, reads])

  const revoked = (left: string[]): void => {
    setNotice(
      left.length > 0
        ? translate(
            'research.mirrors.leftOn',
            'Revoked. {{servers}} could not be reached and still lists it; revoke it there again later.',
            { servers: left.join(', ') }
          )
        : null
    )
    setReads((count) => count + 1)
  }

  return (
    <SearchableSetting {...entry} id={entry.targetSectionId}>
      <div className="space-y-3">
        <div className="space-y-1">
          <h3 className="text-sm font-medium text-foreground">{entry.title}</h3>
          <p className="max-w-[72ch] text-xs text-muted-foreground">{entry.description}</p>
        </div>
        {overview === null ? null : overview.rows.length === 0 ? (
          <p className="text-xs text-muted-foreground" data-mirrors-empty="">
            {translate(
              'research.mirrors.empty',
              'No mirrors yet. Aster asks in the chat the first time an agent sends a Run to another server while your relay is on.'
            )}
          </p>
        ) : (
          <ul
            aria-label={entry.title}
            className="divide-y divide-border/60 overflow-hidden rounded-[10px] border border-border/60"
          >
            {overview.rows.map((row) => (
              <MirrorRow key={row.mirror.id} row={row} onRevoked={revoked} />
            ))}
          </ul>
        )}
        {notice ? <p className="text-xs text-muted-foreground">{notice}</p> : null}
        {overview && overview.unreachable.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            {translate(
              'research.mirrors.unreachable',
              'Could not reach {{servers}}; mirrors kept only there are not listed.',
              { servers: overview.unreachable.join(', ') }
            )}
          </p>
        ) : null}
      </div>
    </SearchableSetting>
  )
}
