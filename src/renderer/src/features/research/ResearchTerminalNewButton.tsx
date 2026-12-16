import { ChevronDown, Plus, SquareTerminal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAgentMenuObservation } from '@/components/tab-bar/use-new-tab-agent-menu-rows'
import { useAgentDetectionTargetForWorktree } from '@/hooks/useAgentDetectionTarget'
import { AgentIcon, getAgentCatalog } from '@/lib/agent-catalog'
import { translate } from '@/i18n/i18n'
import type { TuiAgent } from '../../../../shared/tui-agent'

/** The agents this workspace's machine can run in a terminal, the person's default first. */
export function useResearchTerminalAgents(workspaceId: string | null): TuiAgent[] | null {
  const detectionTarget = useAgentDetectionTargetForWorktree(workspaceId)
  const { model } = useAgentMenuObservation(workspaceId, Boolean(workspaceId), detectionTarget)
  if (model.state !== 'settled') {
    return null
  }
  const detected = model.detection.detectedIds
  const agents: TuiAgent[] = []
  for (const row of model.rows) {
    if (row.kind === 'chat-unavailable' && detected && !detected.includes(row.agent)) {
      continue
    }
    if (!agents.includes(row.agent)) {
      agents.push(row.agent)
    }
  }
  return agents
}

export function researchAgentName(agent: TuiAgent): string {
  return getAgentCatalog().find((entry) => entry.id === agent)?.label ?? agent
}

/**
 * "+" starts a shell in one click; the ▾ beside it lists the shell and every terminal agent
 * (Claude, Codex, …) the workspace's machine has.
 */
export function ResearchTerminalNewButton({
  workspaceId,
  onShell,
  onAgent
}: {
  workspaceId: string
  onShell: () => void
  onAgent: (agent: TuiAgent) => void
}): React.JSX.Element {
  const agents = useResearchTerminalAgents(workspaceId)
  const newLabel = translate('research.panels.terminal.new', 'New terminal')
  const moreLabel = translate('research.panels.terminal.newAgent', 'Start a terminal agent')
  return (
    <div className="flex items-center">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button size="icon-bar" variant="quiet" aria-label={newLabel} onClick={onShell}>
            <Plus aria-hidden />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={4}>
          {newLabel}
        </TooltipContent>
      </Tooltip>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button size="icon-bar" variant="quiet" aria-label={moreLabel} className="w-5">
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {moreLabel}
          </TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="min-w-52">
          <DropdownMenuItem onSelect={onShell}>
            <SquareTerminal aria-hidden />
            {translate('research.panels.terminal.shell', 'Shell')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>
            {translate('research.panels.terminal.agentsHeading', 'Terminal agents')}
          </DropdownMenuLabel>
          {agents === null ? (
            <DropdownMenuItem disabled>
              {translate('research.panels.terminal.agentsLoading', 'Looking for agents…')}
            </DropdownMenuItem>
          ) : agents.length === 0 ? (
            <DropdownMenuItem disabled>
              {translate('research.panels.terminal.noAgents', 'No agents found on this machine')}
            </DropdownMenuItem>
          ) : (
            agents.map((agent) => (
              <DropdownMenuItem key={agent} onSelect={() => onAgent(agent)}>
                <AgentIcon agent={agent} size={14} />
                {researchAgentName(agent)}
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
