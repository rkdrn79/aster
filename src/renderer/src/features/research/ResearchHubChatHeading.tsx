import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import { AgentIcon } from '@/lib/agent-catalog'
import { formatAgentTypeLabel } from '../../../../shared/agent-type-label'
import type { AgentType } from '../../../../shared/agent-status-types'
import { knownResearchAgent } from './research-chat-agent'

/**
 * The hub's one header line: whose project, which chat (its title, renamed in place), and which
 * agent and model run it. The chat's own controls (branches, its menu) come after it.
 */
export function ResearchHubChatHeading({
  projectName,
  title,
  untitled,
  agent,
  modelLabel,
  renaming,
  onRenamingChange,
  onRename,
  grip,
  actions
}: {
  projectName: string
  title: string
  /** No chat bound yet: the title is a note, not something to rename. */
  untitled: boolean
  /** The chat's agent: its name and, where known, the mark its row in the sidebar wears. */
  agent: AgentType | null
  modelLabel: string | null
  renaming: boolean
  onRenamingChange: (renaming: boolean) => void
  onRename: (title: string) => void
  grip: React.ReactNode
  actions: React.ReactNode
}): React.JSX.Element {
  useTranslation()
  const renameLabel = translate('research.hub.renameChat', 'Rename chat')
  const agentLabel = agent ? formatAgentTypeLabel(agent) : null
  const mark = knownResearchAgent(agent)
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2" data-research-hub-heading="">
      {grip}
      <span
        className="max-w-[35%] shrink-0 truncate text-sm text-muted-foreground"
        title={projectName}
      >
        {projectName}
      </span>
      <span aria-hidden className="shrink-0 text-sm text-muted-foreground/60">
        /
      </span>
      <h1 className="min-w-0 truncate text-base leading-tight font-medium">
        {renaming && !untitled ? (
          <TitleField
            title={title}
            label={renameLabel}
            onDone={(next) => {
              onRenamingChange(false)
              if (next !== null) {
                onRename(next)
              }
            }}
          />
        ) : untitled ? (
          <span className="text-muted-foreground">{title}</span>
        ) : (
          <button
            type="button"
            title={renameLabel}
            aria-label={`${title}, ${renameLabel}`}
            className="max-w-full truncate rounded-md px-1 text-left outline-none transition-colors duration-(--duration-fast) ease-out-quint hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => onRenamingChange(true)}
          >
            {title}
          </button>
        )}
      </h1>
      {agentLabel ? (
        <span
          data-research-hub-agent=""
          title={
            modelLabel
              ? translate('research.hub.agentModel', '{{agent}} with {{model}}', {
                  agent: agentLabel,
                  model: modelLabel
                })
              : agentLabel
          }
          className="flex min-w-0 shrink items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground"
        >
          {mark ? (
            <span aria-hidden className="flex size-3.5 shrink-0 items-center justify-center">
              <AgentIcon agent={mark} size={14} />
            </span>
          ) : null}
          <span className="shrink-0 text-foreground/80">{agentLabel}</span>
          {modelLabel ? (
            <>
              <span aria-hidden className="text-muted-foreground/60">
                ·
              </span>
              <span className="min-w-0 truncate font-mono">{modelLabel}</span>
            </>
          ) : null}
        </span>
      ) : null}
      <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div>
    </div>
  )
}

/** The title as a field: Enter or leaving it saves, Esc keeps the old title. */
function TitleField({
  title,
  label,
  onDone
}: {
  title: string
  label: string
  onDone: (title: string | null) => void
}): React.JSX.Element {
  const [value, setValue] = useState(title)
  const settled = useRef(false)
  function finish(next: string | null): void {
    if (settled.current) {
      return
    }
    settled.current = true
    const trimmed = next?.trim() ?? ''
    onDone(next === null || trimmed === '' || trimmed === title ? null : trimmed)
  }
  return (
    <Input
      autoFocus
      density="compact"
      value={value}
      maxLength={120}
      aria-label={label}
      className="w-72 max-w-full"
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          finish(value)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          finish(null)
        }
      }}
    />
  )
}
