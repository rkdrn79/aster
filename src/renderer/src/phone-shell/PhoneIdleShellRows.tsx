import { ChevronDown, SquareTerminal } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePhoneNavigation } from './phone-navigation-store'
import type { PhoneSession } from './phone-sessions'
import { PhoneRow } from './PhoneListLayout'
import { translate } from '@/i18n/i18n'

/**
 * Plain shells at a prompt or no longer running, folded behind one row so agents and live work
 * lead the list. Renders rows only; the caller's section frames them.
 */
export function PhoneIdleShellRows({
  sessions,
  renderRow
}: {
  sessions: readonly PhoneSession[]
  renderRow: (session: PhoneSession) => React.ReactNode
}): React.JSX.Element | null {
  const shown = usePhoneNavigation((state) => state.idleShellsShown)
  const setShown = usePhoneNavigation((state) => state.setIdleShellsShown)
  if (sessions.length === 0) {
    return null
  }
  const count = sessions.length
  return (
    <>
      <PhoneRow
        leading={<SquareTerminal className="size-[18px]" aria-hidden />}
        title={
          shown
            ? translate('web.phone.idleShells.hide', 'Hide idle terminals')
            : translate('web.phone.idleShells.show', 'Show {{count}} idle terminals', {
                count,
                defaultValue_one: 'Show {{count}} idle terminal'
              })
        }
        subtitle={
          shown
            ? undefined
            : translate('web.phone.idleShells.hint', 'At a prompt or no longer running')
        }
        trailing={
          <ChevronDown
            className={cn(
              'size-4 text-muted-foreground transition-transform motion-reduce:transition-none',
              shown && 'rotate-180'
            )}
            aria-hidden
          />
        }
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
      />
      {shown ? sessions.map(renderRow) : null}
    </>
  )
}
