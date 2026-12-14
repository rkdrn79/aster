import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { Button } from '../ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select'
import {
  MAX_CHAIN_ENTRIES,
  supportedEfforts,
  type ModelChainEntry,
  type ModelWorkProvider
} from '../../../../shared/model-work-categories'
import { getAgentSessionOptionCatalog } from '../../../../shared/agent-session-option-catalog'
import type { ChainEdit } from './model-by-work-edit'

const DEFAULT_EFFORT = '__default__'

const PROVIDER_NAMES: Record<ModelWorkProvider, string> = {
  claude: 'Claude',
  codex: 'Codex',
  gemini: 'Gemini'
}

/** The models Aster's catalog lists for a provider, plus one the chain already holds. */
function modelChoices(
  provider: ModelWorkProvider,
  current: string
): { id: string; label: string }[] {
  const catalog = getAgentSessionOptionCatalog(provider)?.models ?? []
  const choices = catalog.map((model) => ({ id: model.id, label: model.label }))
  return choices.some((choice) => choice.id === current)
    ? choices
    : [...choices, { id: current, label: current }]
}

type Props = {
  provider: ModelWorkProvider
  chain: readonly ModelChainEntry[]
  custom: boolean
  onEdit: (edit: ChainEdit) => void
}

/** One provider's chain for one kind of work: models in the order Aster tries them. */
export function ModelByWorkChainEditor({
  provider,
  chain,
  custom,
  onEdit
}: Props): React.JSX.Element {
  const name = PROVIDER_NAMES[provider]
  const usedModels = new Set(chain.map((entry) => entry.model))
  const unused = (getAgentSessionOptionCatalog(provider)?.models ?? []).find(
    (model) => !usedModels.has(model.id)
  )
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">{name}</span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={!custom}
          onClick={() => onEdit({ kind: 'reset' })}
        >
          {translate('research.modelByWork.useDefaults', 'Use defaults')}
        </Button>
      </div>
      <ol className="space-y-1.5">
        {chain.map((entry, index) => {
          const efforts = supportedEfforts(entry.model)
          return (
            <li key={entry.model} className="flex items-center gap-1.5">
              <span className="w-4 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              <Select
                value={entry.model}
                onValueChange={(model) => onEdit({ kind: 'model', index, model })}
              >
                <SelectTrigger
                  className="h-8 min-w-0 flex-1"
                  aria-label={translate(
                    'research.modelByWork.modelAria',
                    '{{provider}} model {{number}}',
                    {
                      provider: name,
                      number: index + 1
                    }
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {modelChoices(provider, entry.model).map((choice) => (
                    <SelectItem key={choice.id} value={choice.id}>
                      {choice.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {efforts && efforts.length > 0 ? (
                <Select
                  value={entry.effort ?? DEFAULT_EFFORT}
                  onValueChange={(value) =>
                    onEdit({
                      kind: 'effort',
                      index,
                      effort: value === DEFAULT_EFFORT ? null : value
                    })
                  }
                >
                  <SelectTrigger
                    className="h-8 w-[104px] shrink-0"
                    aria-label={translate(
                      'research.modelByWork.effortAria',
                      '{{provider}} effort {{number}}',
                      {
                        provider: name,
                        number: index + 1
                      }
                    )}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={DEFAULT_EFFORT}>
                      {translate('research.modelByWork.effortDefault', 'Default effort')}
                    </SelectItem>
                    {efforts.map((effort) => (
                      <SelectItem key={effort} value={effort}>
                        {effort}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={index === 0}
                aria-label={translate('research.modelByWork.moveUp', 'Move up')}
                onClick={() => onEdit({ kind: 'move', index, by: -1 })}
              >
                <ArrowUp aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={index === chain.length - 1}
                aria-label={translate('research.modelByWork.moveDown', 'Move down')}
                onClick={() => onEdit({ kind: 'move', index, by: 1 })}
              >
                <ArrowDown aria-hidden />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={chain.length === 1}
                aria-label={translate('research.modelByWork.remove', 'Remove')}
                onClick={() => onEdit({ kind: 'remove', index })}
              >
                <X aria-hidden />
              </Button>
            </li>
          )
        })}
      </ol>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={chain.length >= MAX_CHAIN_ENTRIES || !unused}
        onClick={() => unused && onEdit({ kind: 'add', model: unused.id })}
      >
        <Plus aria-hidden />
        {translate('research.modelByWork.addModel', 'Add model')}
      </Button>
    </div>
  )
}
