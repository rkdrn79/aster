import { useState } from 'react'
import { Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import {
  assembleAllReplies,
  assembleGeneralResponse,
  reviewerReplyFileName
} from '../../../../research-harness/research-rebuttal-assemble.mjs'
import type {
  RebuttalMeta,
  RebuttalSharedAnswerMode
} from '../../../../research-harness/research-rebuttal-model.mjs'
import { ResearchRebuttalSlotField } from './ResearchRebuttalSlotField'
import { useRebuttalTranslationLookup } from './ResearchRebuttalTranslation'
import { translatedBundle } from './research-rebuttal-translation-view'
import { ResearchRebuttalPdfPanel } from './ResearchRebuttalPdfPanel'
import { writeRebuttalOutput } from './research-rebuttal-mutations'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import type { RebuttalActions } from './use-research-rebuttal-actions'
import { OutputCard } from './ResearchRebuttalOutputCard'

type Output = 'replies' | 'general' | 'pdf'

function sharedLabel(mode: RebuttalSharedAnswerMode): string {
  switch (mode) {
    case 'reviewer':
      return translate('research.rebuttal.assemble.sharedReviewer', 'First reviewer')
    case 'general':
      return translate('research.rebuttal.assemble.general', 'General response')
    case 'repeat':
      return translate('research.rebuttal.assemble.sharedRepeat', 'Every reply')
  }
}

type Props = {
  snapshot: RebuttalSnapshot
  readOnly: boolean
  /** Resolves to an error message, or null once saved. */
  onUpdateMeta: (change: (meta: RebuttalMeta) => RebuttalMeta) => Promise<string | null>
  actions: Pick<RebuttalActions, 'saveReply' | 'acceptProposal' | 'discardProposal'>
  /** Fixes the view to one output and hides the switch. */
  only?: Output
}

export function ResearchRebuttalAssemble({
  snapshot,
  readOnly,
  onUpdateMeta,
  actions,
  only
}: Props): React.JSX.Element {
  const [chosenOutput, setOutput] = useState<Output>('replies')
  const output = only ?? chosenOutput
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { bundle } = snapshot
  const { meta } = bundle
  const replies = assembleAllReplies(bundle)
  const general = assembleGeneralResponse(bundle)
  const lookup = useRebuttalTranslationLookup()
  const translatedGeneral = output === 'general' && lookup ? translatedBundle(bundle, lookup) : null

  async function saveOutputs(): Promise<void> {
    try {
      for (const reply of replies) {
        await writeRebuttalOutput(snapshot, reviewerReplyFileName(reply), reply.text)
      }
      await writeRebuttalOutput(snapshot, 'general.md', general.text)
      setSavedAt(new Date().toLocaleTimeString())
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-end gap-3">
        {only ? null : (
          <ToggleGroup
            type="single"
            variant="outline"
            size="xs"
            value={output}
            aria-label={translate('research.rebuttal.assemble.output', 'Output')}
            onValueChange={(value) => {
              if (value === 'replies' || value === 'general' || value === 'pdf') {
                setOutput(value)
              }
            }}
          >
            <ToggleGroupItem value="replies">
              {translate('research.rebuttal.assemble.reviewerReplies', 'Reviewer replies')}
            </ToggleGroupItem>
            <ToggleGroupItem value="general">
              {translate('research.rebuttal.assemble.general', 'General response')}
            </ToggleGroupItem>
            <ToggleGroupItem value="pdf">
              {translate('research.rebuttal.assemble.pdf', 'One-page PDF')}
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        {output === 'pdf' ? null : (
          <>
            <div className="space-y-1">
              <label
                htmlFor="rebuttal-reply-limit"
                className="block text-2xs text-muted-foreground"
              >
                {output === 'general'
                  ? translate('research.rebuttal.assemble.generalLimit', 'General limit')
                  : translate('research.rebuttal.assemble.replyLimit', 'Reply limit')}
              </label>
              <Input
                id="rebuttal-reply-limit"
                key={`${output}:${output === 'general' ? meta.limits.generalChars : meta.limits.replyChars}`}
                type="number"
                min={200}
                max={100000}
                step={100}
                disabled={readOnly}
                className="h-6 w-24"
                defaultValue={
                  output === 'general' ? meta.limits.generalChars : meta.limits.replyChars
                }
                onBlur={(event) => {
                  const value = Number(event.target.value)
                  const key = output === 'general' ? 'generalChars' : 'replyChars'
                  if (Number.isInteger(value) && value !== meta.limits[key]) {
                    void onUpdateMeta((current) => ({
                      ...current,
                      limits: { ...current.limits, [key]: value }
                    })).then(setError)
                  }
                }}
              />
            </div>
            <div className="space-y-1">
              <span className="block text-2xs text-muted-foreground">
                {translate('research.rebuttal.assemble.sharedIn', 'Shared answers in')}
              </span>
              <ToggleGroup
                type="single"
                variant="outline"
                size="xs"
                value={meta.assembly.shared}
                disabled={readOnly}
                aria-label={translate('research.rebuttal.assemble.sharedIn', 'Shared answers in')}
                onValueChange={(value) => {
                  if (value === 'reviewer' || value === 'general' || value === 'repeat') {
                    void onUpdateMeta((current) => ({
                      ...current,
                      assembly: { ...current.assembly, shared: value }
                    })).then(setError)
                  }
                }}
              >
                {(['reviewer', 'general', 'repeat'] as const).map((mode) => (
                  <ToggleGroupItem key={mode} value={mode}>
                    {sharedLabel(mode)}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            {readOnly ? null : (
              <Button
                size="xs"
                variant="ghost"
                className="ml-auto"
                onClick={() => void saveOutputs()}
              >
                <Save aria-hidden />{' '}
                {translate('research.rebuttal.assemble.saveOutputs', 'Save to responses/')}
              </Button>
            )}
          </>
        )}
      </div>
      {savedAt && output !== 'pdf' ? (
        <p role="status" className="text-xs text-muted-foreground">
          {translate(
            'research.rebuttal.assemble.savedAt',
            'Saved to {{directory}}/responses/ at {{time}}.',
            {
              directory: snapshot.directory,
              time: savedAt
            }
          )}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {output === 'replies' ? (
        replies.length ? (
          replies.map((reply) => {
            const reviewer = meta.reviewers.find((entry) => entry.id === reply.reviewer)
            return (
              <OutputCard
                key={`${reply.reviewer}-${reply.round}`}
                title={`${translate('research.rebuttal.assemble.replyTo', 'Reply to {{name}}', {
                  name: `${reply.name}${reply.name === reply.reviewer ? '' : ` (${reply.reviewer})`}`
                })}${
                  reply.round > 1
                    ? ` · ${translate('research.rebuttal.assemble.round', 'round {{round}}', { round: reply.round })}`
                    : ''
                }`}
                text={reply.text}
                chars={reply.chars}
                limit={reply.limit}
                missing={reply.missing}
              >
                {reply.round > 1 ? null : (
                  <details className="mx-4 rounded-lg bg-muted/50 px-3 py-2 dark:bg-muted/40">
                    <summary className="cursor-pointer text-xs text-muted-foreground select-none">
                      {reviewer?.opening
                        ? translate('research.rebuttal.assemble.opening', 'Opening')
                        : translate('research.rebuttal.assemble.openingNone', 'Opening (none)')}
                    </summary>
                    <ResearchRebuttalSlotField
                      className="mt-2"
                      snapshot={snapshot}
                      slot={`opening:${reply.reviewer}`}
                      label={translate(
                        'research.rebuttal.assemble.openingFor',
                        'Opening for {{reviewer}}',
                        {
                          reviewer: reply.reviewer
                        }
                      )}
                      value={reviewer?.opening ?? ''}
                      readOnly={readOnly}
                      rows={3}
                      placeholder={translate(
                        'research.rebuttal.assemble.openingPlaceholder',
                        'One or two sentences before the answers, e.g. thanks and the main change'
                      )}
                      actions={actions}
                    />
                  </details>
                )}
              </OutputCard>
            )
          })
        ) : (
          <p className="text-sm text-muted-foreground">
            {translate('research.rebuttal.assemble.addReviews', 'Add reviews to assemble replies')}
          </p>
        )
      ) : output === 'general' ? (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            <ResearchRebuttalSlotField
              snapshot={snapshot}
              slot="general:intro"
              label={translate('research.rebuttal.assemble.intro', 'Intro')}
              value={meta.general.intro}
              readOnly={readOnly}
              placeholder={translate(
                'research.rebuttal.assemble.introPlaceholder',
                'Thank the reviewers once and name the main changes'
              )}
              actions={actions}
            />
            <ResearchRebuttalSlotField
              snapshot={snapshot}
              slot="general:closing"
              label={translate('research.rebuttal.assemble.closing', 'Closing')}
              value={meta.general.closing}
              readOnly={readOnly}
              placeholder={translate(
                'research.rebuttal.assemble.closingPlaceholder',
                'Optional closing sentence'
              )}
              actions={actions}
            />
          </div>
          <OutputCard
            title={translate('research.rebuttal.assemble.general', 'General response')}
            text={general.text}
            chars={general.chars}
            limit={general.limit}
            missing={general.missing}
            translation={
              translatedGeneral && lookup
                ? {
                    label: lookup.label,
                    text: assembleGeneralResponse(translatedGeneral).text
                  }
                : null
            }
          />
        </>
      ) : (
        <ResearchRebuttalPdfPanel snapshot={snapshot} readOnly={readOnly} />
      )}
    </div>
  )
}
