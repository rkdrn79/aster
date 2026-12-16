import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import {
  describeFigureChange,
  localizedFigureChange,
  type FigureMergeConflict
} from './research-figure-merge'
import { translate } from '@/i18n/i18n'

type Choice = 'mine' | 'agent'

/** Per element, mine or the agent's, for edits both sides made to the same thing. */
export function ResearchFigureMergeReview({
  open,
  conflicts,
  onOpenChange,
  onApply
}: {
  open: boolean
  conflicts: readonly FigureMergeConflict[]
  onOpenChange: (open: boolean) => void
  onApply: (choices: Record<string, Choice>) => void
}): React.JSX.Element {
  const [picked, setPicked] = useState<Record<string, Choice>>({})
  // Why mine first: the person's edit wins a conflict unless they take the agent's here.
  const choiceFor = (id: string): Choice => picked[id] ?? 'mine'
  const all = (choice: Choice): void =>
    setPicked(Object.fromEntries(conflicts.map((conflict) => [conflict.id, choice])))
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {translate(
              'research.figures.merge.title',
              'You and the agent changed the same {{count}} elements',
              {
                count: conflicts.length,
                defaultValue_one: 'You and the agent changed the same element'
              }
            )}
          </DialogTitle>
          <DialogDescription>
            {translate(
              'research.figures.merge.body',
              'Everything else is merged already. Pick which version to keep for each; the figure is saved once you apply.'
            )}
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-1 text-xs">
          <span className="mr-auto text-muted-foreground">
            {translate('research.figures.merge.keepAll', 'Keep for all:')}
          </span>
          <Button size="xs" variant="outline" onClick={() => all('mine')}>
            {translate('research.figures.merge.mine', 'Mine')}
          </Button>
          <Button size="xs" variant="outline" onClick={() => all('agent')}>
            {translate('research.figures.merge.agents', 'Agent’s')}
          </Button>
        </div>
        <ul
          className="scrollbar-sleek max-h-72 space-y-1 overflow-y-auto"
          aria-label={translate('research.figures.merge.overlap', 'Overlapping edits')}
        >
          {conflicts.map((conflict) => (
            <li
              key={conflict.id}
              className="flex items-center gap-3 rounded-md border border-border px-3 py-2 text-xs"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium" title={conflict.id}>
                  {conflict.label}
                </span>
                <span className="block truncate text-muted-foreground">
                  {translate('research.figures.merge.you', 'You: {{what}}', {
                    what: localizedFigureChange(describeFigureChange(conflict.base, conflict.mine))
                  })}
                  {conflict.companions.length
                    ? ` ${translate('research.figures.merge.withIt', '(+{{count}} with it)', {
                        count: conflict.companions.length
                      })}`
                    : ''}{' '}
                  ·{' '}
                  {translate('research.figures.merge.agent', 'Agent: {{what}}', {
                    what: localizedFigureChange(describeFigureChange(conflict.base, conflict.agent))
                  })}
                </span>
              </span>
              <RadioGroup
                aria-label={translate(
                  'research.figures.merge.keepWhich',
                  'Keep which version of {{label}}',
                  {
                    label: conflict.label
                  }
                )}
                className="flex shrink-0"
                value={choiceFor(conflict.id)}
                onValueChange={(value) =>
                  setPicked((current) => ({
                    ...current,
                    [conflict.id]: value === 'mine' ? 'mine' : 'agent'
                  }))
                }
              >
                <label className="flex items-center gap-1">
                  <RadioGroupItem
                    value="mine"
                    aria-label={translate('research.figures.merge.mine', 'Mine')}
                  />{' '}
                  {translate('research.figures.merge.mine', 'Mine')}
                </label>
                <label className="flex items-center gap-1">
                  <RadioGroupItem
                    value="agent"
                    aria-label={translate('research.figures.merge.agents', 'Agent’s')}
                  />{' '}
                  {translate('research.figures.merge.agents', 'Agent’s')}
                </label>
              </RadioGroup>
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={() => onOpenChange(false)}>
            {translate('research.figures.merge.later', 'Later')}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              onApply(
                Object.fromEntries(
                  conflicts.map((conflict) => [conflict.id, choiceFor(conflict.id)])
                )
              )
            }
          >
            {translate('research.figures.merge.apply', 'Apply and save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
