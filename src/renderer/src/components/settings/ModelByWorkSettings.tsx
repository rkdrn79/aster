import { useEffect, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import {
  activeProjectOwner,
  readProjectChains,
  type ProjectChains
} from '@/features/research/research-model-route'
import {
  MODEL_WORK_CATEGORIES,
  type ModelChainTable,
  type ModelWorkCategory
} from '../../../../shared/model-work-categories'
import { normalizeClaudeTokenSaving } from '../../../../shared/claude-token-saving'
import type { GlobalSettings } from '../../../../shared/global-settings-types'
import { Button } from '../ui/button'
import { SearchableSetting } from './SearchableSetting'
import { SettingsRow, SettingsSwitch } from './SettingsFormControls'
import { ModelByWorkChainEditor } from './ModelByWorkChainEditor'
import { getModelWorkCategoryWords } from './model-by-work-copy'
import {
  MODEL_BY_WORK_PROVIDERS,
  applyChainEdit,
  chainSummary,
  effectiveChain,
  resetRow,
  rowIsCustom
} from './model-by-work-edit'
import {
  getModelByWorkSearchEntry,
  getModelByWorkSubagentSearchEntry
} from './research-settings-search'

/** The model Claude Code subagents get when they follow Model by work: the first Claude model of Analysis. */
export function subagentModelFromChains(chains: ModelChainTable | undefined): string {
  const { chain } = effectiveChain(chains, 'analysis', 'claude')
  return chain[0].model
}

/** Which rows the open project's chain file sets, and what became of the file. */
function useProjectChains(): ProjectChains | null {
  const [project, setProject] = useState<ProjectChains | null>(null)
  const workspaceId = useAppStore((state) => state.activeWorktreeId)
  useEffect(() => {
    const owner = activeProjectOwner()
    let cancelled = false
    if (!owner) {
      setProject(null)
      return undefined
    }
    void readProjectChains(owner)
      .then((read) => !cancelled && setProject(read))
      .catch(() => !cancelled && setProject(null))
    return () => {
      cancelled = true
    }
  }, [workspaceId])
  return project
}

type Props = {
  settings: GlobalSettings
  updateSettings: (updates: Partial<GlobalSettings>) => void | Promise<void>
}

/** Settings, Research: which model each kind of work Aster starts on its own gets, and what comes next. */
export function ModelByWorkSettings({ settings, updateSettings }: Props): React.JSX.Element {
  const entry = getModelByWorkSearchEntry()
  const subagentEntry = getModelByWorkSubagentSearchEntry()
  const [open, setOpen] = useState<ModelWorkCategory | null>(null)
  const project = useProjectChains()
  const chains = settings.researchModelChains
  const subagentsOn = Boolean(settings.claudeTokenSaving?.subagentModelByWork)

  const save = (next: ModelChainTable): void => {
    const updates: Partial<GlobalSettings> = { researchModelChains: next }
    if (subagentsOn) {
      // The switch follows the Analysis row, so an edit to it moves the subagents with it.
      updates.claudeTokenSaving = {
        ...normalizeClaudeTokenSaving(settings.claudeTokenSaving),
        subagentModelByWork: subagentModelFromChains(next)
      }
    }
    void updateSettings(updates)
  }
  const setSubagents = (on: boolean): void => {
    const saving = normalizeClaudeTokenSaving(settings.claudeTokenSaving)
    const { subagentModelByWork: _off, ...rest } = saving
    void updateSettings({
      claudeTokenSaving: on
        ? { ...rest, subagentModelByWork: subagentModelFromChains(chains) }
        : rest
    })
  }

  return (
    <div className="space-y-4">
      <SearchableSetting {...entry} id={entry.targetSectionId}>
        <div className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-sm font-medium text-foreground">{entry.title}</h3>
            <p className="max-w-[72ch] text-xs text-muted-foreground">{entry.description}</p>
          </div>
          <div className="overflow-hidden rounded-[10px] border border-border/60">
            <div
              className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 border-b border-border/60 bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground"
              role="row"
            >
              <span>{translate('research.modelByWork.columnWork', 'Work')}</span>
              <span>Claude</span>
              <span>Codex</span>
              <span className="w-[116px]" />
            </div>
            {MODEL_WORK_CATEGORIES.map((category) => (
              <ModelByWorkRow
                key={category}
                category={category}
                chains={chains}
                expanded={open === category}
                projectSetsRow={project?.report.status === 'ok' && category in project.chains}
                onToggle={() => setOpen(open === category ? null : category)}
                onSave={save}
              />
            ))}
          </div>
          {project?.report.status === 'invalid' ? (
            <p className="text-xs text-muted-foreground" role="status">
              {translate(
                'research.modelByWork.projectIgnored',
                '{{path}} was ignored: {{problem}}.',
                { path: project.report.path, problem: project.report.problems[0] ?? '' }
              )}
            </p>
          ) : null}
        </div>
      </SearchableSetting>
      <SearchableSetting {...subagentEntry} id={subagentEntry.targetSectionId}>
        <SettingsRow
          label={subagentEntry.title}
          description={subagentEntry.description}
          control={
            <SettingsSwitch
              checked={subagentsOn}
              onChange={() => setSubagents(!subagentsOn)}
              ariaLabel={subagentEntry.title}
            />
          }
        />
      </SearchableSetting>
    </div>
  )
}

type RowProps = {
  category: ModelWorkCategory
  chains: ModelChainTable | undefined
  expanded: boolean
  projectSetsRow: boolean
  onToggle: () => void
  onSave: (next: ModelChainTable) => void
}

function ModelByWorkRow({
  category,
  chains,
  expanded,
  projectSetsRow,
  onToggle,
  onSave
}: RowProps): React.JSX.Element {
  const words = getModelWorkCategoryWords()[category]
  const custom = rowIsCustom(chains, category)
  return (
    <div className="border-b border-border/60 last:border-b-0" data-model-by-work-row={category}>
      <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2">
        <button
          type="button"
          className="flex min-w-0 items-center gap-1.5 text-left"
          aria-expanded={expanded}
          onClick={onToggle}
        >
          <ChevronRight
            aria-hidden
            className={cn(
              'size-3.5 shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) ease-out-quint',
              expanded && 'rotate-90'
            )}
          />
          <span className="min-w-0">
            <span className="block truncate text-sm text-foreground">{words.label}</span>
            <span className="block truncate text-xs text-muted-foreground">{words.detail}</span>
          </span>
        </button>
        {MODEL_BY_WORK_PROVIDERS.map((provider) => {
          const { chain, custom: providerCustom } = effectiveChain(chains, category, provider)
          return (
            <span
              key={provider}
              className={cn(
                'truncate font-mono text-xs tabular-nums',
                providerCustom ? 'text-foreground' : 'text-muted-foreground'
              )}
              title={chainSummary(chain)}
            >
              {chainSummary(chain)}
            </span>
          )
        })}
        <span className="flex w-[116px] items-center justify-end gap-1.5">
          {projectSetsRow ? (
            <span
              className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
              title={translate(
                'research.modelByWork.projectRowTitle',
                "The open project's model-chains file sets this row."
              )}
            >
              {translate('research.modelByWork.projectRow', 'Project file')}
            </span>
          ) : null}
          {custom ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onSave(resetRow(chains, category))}
            >
              {translate('research.modelByWork.useDefaults', 'Use defaults')}
            </Button>
          ) : null}
        </span>
      </div>
      {expanded ? (
        <div className="flex gap-6 border-t border-border/60 bg-muted/20 px-3 py-3">
          {MODEL_BY_WORK_PROVIDERS.map((provider) => {
            const { chain, custom: providerCustom } = effectiveChain(chains, category, provider)
            return (
              <ModelByWorkChainEditor
                key={provider}
                provider={provider}
                chain={chain}
                custom={providerCustom}
                onEdit={(edit) => onSave(applyChainEdit(chains, category, provider, edit))}
              />
            )
          })}
        </div>
      ) : null}
    </div>
  )
}
