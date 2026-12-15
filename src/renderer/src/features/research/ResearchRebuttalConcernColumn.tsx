import { Check, ChevronDown, FilePenLine, FlaskConical, MessageCircle, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import {
  CLUSTER_ACTIONS,
  localPointLabel,
  type RebuttalBundle,
  type RebuttalClusterAction
} from '../../../../research-harness/research-rebuttal-model.mjs'
import { pointTypeLabel } from './research-rebuttal-highlights'
import { RebuttalTranslationLine } from './ResearchRebuttalTranslation'
import { sharedWith, type RebuttalAnswer } from './research-rebuttal-view'
import type { ClusterLinks, RebuttalActions } from './use-research-rebuttal-actions'
import { INSET_WELL, TAG_CHIP } from './research-surface-classes'

const ACTION_ICONS: Record<RebuttalClusterAction, typeof FlaskConical> = {
  experiment: FlaskConical,
  text: FilePenLine,
  clarify: MessageCircle
}

function actionLabel(action: RebuttalClusterAction): string {
  switch (action) {
    case 'experiment':
      return translate('research.rebuttal.action.experiment', 'New experiment')
    case 'text':
      return translate('research.rebuttal.action.text', 'Paper edit')
    case 'clarify':
      return translate('research.rebuttal.action.clarify', 'Clarify in reply')
  }
}

type Props = {
  answer: RebuttalAnswer
  reviewerId: string
  stacked: boolean
  readOnly: boolean
  links: ClusterLinks | null
  bundle: RebuttalBundle
  actions: RebuttalActions
  onError: (message: string | null) => void
}

/** The left half of an answer row: what the reviewer said and how we plan to answer it. */
export function ResearchRebuttalConcernColumn({
  answer,
  reviewerId,
  stacked,
  readOnly,
  links,
  bundle,
  actions,
  onError
}: Props): React.JSX.Element {
  const { cluster, points, label: answerLabel } = answer
  const shared = sharedWith(bundle, answer, reviewerId)
  const first = points[0]
  const title = cluster?.title || first?.summary || first?.quote || ''
  // Why: a title that is the quote itself is translated under the quote instead.
  const titleKey = cluster?.title
    ? `title:${cluster.id}`
    : first?.summary
      ? `summary:${first.id}`
      : null
  const ActionIcon = cluster ? ACTION_ICONS[cluster.action] : null

  async function run(task: () => Promise<string | null>): Promise<void> {
    onError(await task())
  }

  return (
    <div className={cn(INSET_WELL, 'm-2 min-w-0 space-y-2 px-3 py-3', !stacked && 'mr-0')}>
      <div className="flex flex-wrap items-center gap-2 text-2xs">
        <span className="font-mono font-medium text-muted-foreground">{answerLabel}</span>
        {points.map((point) => (
          <span
            key={point.id}
            title={pointTypeLabel(point.type)}
            className={cn(TAG_CHIP, 'font-mono')}
          >
            {point.origin === 'prediction'
              ? translate('research.rebuttal.concern.anticipated', 'Anticipated')
              : localPointLabel(point.id)}
          </span>
        ))}
        <span className="text-muted-foreground">{pointTypeLabel(first?.type ?? 'other')}</span>
        {shared.length ? (
          <span
            className={cn(TAG_CHIP, 'ml-auto')}
            title={translate(
              'research.rebuttal.concern.sharedTitle',
              'The same concern from {{reviewers}}: one answer serves them all.',
              { reviewers: shared.join(', ') }
            )}
          >
            {translate('research.rebuttal.concern.alsoRaisedBy', 'Also {{reviewers}}', {
              reviewers: shared.join(', ')
            })}
          </span>
        ) : null}
      </div>
      <div className="space-y-0.5">
        <h3 className="text-sm font-medium leading-5">{title}</h3>
        <RebuttalTranslationLine tkey={titleKey} source={title} />
      </div>
      {points.map((point) =>
        point.quote ? (
          <div key={point.id} className="space-y-1">
            <p className="border-l-2 border-border pl-3 text-xs leading-5 text-muted-foreground">
              <span className="font-mono text-3xs">
                {points.length > 1 ? `${localPointLabel(point.id)} ` : ''}
              </span>
              “{point.quote}”
            </p>
            <RebuttalTranslationLine tkey={`quote:${point.id}`} source={point.quote} />
          </div>
        ) : point.origin === 'prediction' ? (
          <p key={point.id} className="text-xs leading-5 text-muted-foreground">
            {translate(
              'research.rebuttal.concern.predictedNote',
              'Predicted by the simulated reviewer, not something they wrote'
            )}
          </p>
        ) : null
      )}
      {cluster?.plan ? (
        <p className="text-xs leading-5 text-muted-foreground">
          <span className="font-medium text-foreground">
            {translate('research.rebuttal.concern.plan', 'Plan.')}{' '}
          </span>
          {cluster.plan}
        </p>
      ) : null}
      {cluster && !readOnly ? (
        <div className="-mx-1 flex flex-wrap items-center gap-1 pt-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="xs" variant="ghost">
                {ActionIcon ? <ActionIcon aria-hidden /> : null}
                {actionLabel(cluster.action)}
                <ChevronDown aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {CLUSTER_ACTIONS.map((action) => (
                <DropdownMenuItem
                  key={action}
                  onSelect={() => void run(() => actions.changeCluster(cluster.id, { action }))}
                >
                  {actionLabel(action)}
                  {cluster.action === action ? (
                    <Check className="ml-auto size-4" aria-hidden />
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {links?.onOpenExperiment ? (
            <Button
              size="xs"
              variant="ghost"

              onClick={links.onOpenExperiment}
            >
              <FlaskConical aria-hidden />{' '}
              {links.experimentName ??
                translate('research.rebuttal.concern.openExperiment', 'Open Experiment')}
            </Button>
          ) : links?.onCreateExperiment && cluster.action === 'experiment' ? (
            <Button
              size="xs"
              variant="ghost"

              onClick={() => links.onCreateExperiment && void run(links.onCreateExperiment)}
            >
              <Plus aria-hidden />{' '}
              {translate('research.rebuttal.concern.createExperiment', 'Create Experiment')}
            </Button>
          ) : null}
          {links?.onOpenWriting ? (
            <Button size="xs" variant="ghost" onClick={links.onOpenWriting}>
              <FilePenLine aria-hidden />{' '}
              {translate('research.rebuttal.paperChange.open', 'Open in Writing')}
            </Button>
          ) : null}
          {cluster.action === 'text' ? (
            <Button
              size="xs"
              variant="ghost"

              onClick={() =>
                void run(() => actions.askAgent({ kind: 'paper-change', clusterId: cluster.id }))
              }
            >
              <FilePenLine aria-hidden />{' '}
              {translate('research.rebuttal.concern.proposePaperChange', 'Propose paper change')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
