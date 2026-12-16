import { MoreHorizontal, Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { RebuttalAgentEditMode } from '../../../../research-harness/research-rebuttal-model.mjs'
import { RebuttalExportItems } from './ResearchRebuttalMenus'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'

function agentEditModes(): readonly { mode: RebuttalAgentEditMode; label: string; hint: string }[] {
  return [
    {
      mode: 'apply',
      label: translate('research.rebuttal.menu.applyDirectly', 'Apply directly'),
      hint: translate(
        'research.rebuttal.menu.applyHint',
        'Agent edits land in the reply. Undo is one click, and earlier text stays in Versions.'
      )
    },
    {
      mode: 'ask',
      label: translate('research.rebuttal.menu.askFirst', 'Ask first'),
      hint: translate(
        'research.rebuttal.menu.askHint',
        'Edits to a reply that has text wait for you to accept them.'
      )
    }
  ]
}

/** Taking every reply out, and the settings for this rebuttal that the person rarely changes. */
export function ResearchRebuttalPageMenu({
  agentEdits,
  readOnly,
  onAgentEditsChange,
  snapshot,
  compact = false
}: {
  agentEdits: RebuttalAgentEditMode
  readOnly: boolean
  onAgentEditsChange: (mode: RebuttalAgentEditMode) => void
  /** The rebuttal whose replies the export items take out. */
  snapshot: RebuttalSnapshot
  /** In a hub panel's tab bar, beside the panel's own "⋯": a settings icon tells them apart. */
  compact?: boolean
}): React.JSX.Element {
  const modes = agentEditModes()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size={compact ? 'icon-bar' : 'icon-xs'}
          variant={compact ? 'quiet' : 'ghost'}
          aria-label={translate('research.rebuttal.menu.settings', 'Rebuttal options')}
          title={translate('research.rebuttal.menu.settings', 'Rebuttal options')}
        >
          {compact ? <Settings2 aria-hidden /> : <MoreHorizontal aria-hidden />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel>
          {translate('research.rebuttal.menu.replies', 'All replies')}
        </DropdownMenuLabel>
        <RebuttalExportItems snapshot={snapshot} />
        <DropdownMenuSeparator />
        <DropdownMenuLabel>
          {translate('research.rebuttal.menu.agentEdits', 'Agent edits')}
        </DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={agentEdits}
          onValueChange={(value) => {
            const next = modes.find((entry) => entry.mode === value)
            if (next && next.mode !== agentEdits) {
              onAgentEditsChange(next.mode)
            }
          }}
        >
          {modes.map((entry) => (
            <DropdownMenuRadioItem
              key={entry.mode}
              value={entry.mode}
              disabled={readOnly}
              className="items-start"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span>{entry.label}</span>
                <span className="text-2xs leading-4 font-normal text-muted-foreground">
                  {entry.hint}
                </span>
              </span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
