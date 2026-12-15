import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useOptionalShortcutLabel } from '@/hooks/useShortcutLabel'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'

/** The sidebar's quiet way into Settings; the shortcut is named in its tooltip. */
export function ResearchSettingsButton(): React.JSX.Element {
  const shortcut = useOptionalShortcutLabel('research.settings')
  const label = translate('research.navigation.settings', 'Settings')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="quiet"
          size="icon-sm"
          aria-label={label}
          onClick={() => useAppStore.getState().openSettingsPage()}
        >
          <Settings aria-hidden />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top">{shortcut ? `${label} (${shortcut})` : label}</TooltipContent>
    </Tooltip>
  )
}
