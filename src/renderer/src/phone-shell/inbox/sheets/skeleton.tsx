import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { translate } from '@/i18n/i18n'
import {
  confirmDisabledReason,
  savedLineTexts,
  skeletonFields,
  skeletonTitle
} from '@/features/research/research-writing-skeleton-card'
import {
  writingSkeletonListSchema,
  type WritingSkeleton
} from '../../../../../shared/research/research-writing-results'
import type { PhoneInboxHostApi } from '../phone-inbox-host-api'
import type { PhoneInboxEntry } from '../phone-inbox-model'
import type { PhoneInboxBodyProps } from '../phone-inbox-sheet-types'
import {
  PhoneInboxActionButton,
  PhoneInboxActions,
  PhoneInboxField,
  PhoneInboxNotice,
  PhoneInboxRecordState
} from '../PhoneInboxSheetKit'
import { usePhoneInboxRecord } from '../use-phone-inbox-record'

async function loadSkeleton(
  api: PhoneInboxHostApi,
  entry: PhoneInboxEntry
): Promise<WritingSkeleton | null> {
  const { item } = entry
  const answer = await api.call<unknown>(entry.hostId, 'researchWriting.skeletons', {
    worktree: `id:${item.worktreeId}`
  })
  const section = item.kind === 'skeleton' ? item.ref.section.toLowerCase() : ''
  return (
    writingSkeletonListSchema
      .parse(answer)
      .skeletons.find((skeleton) => skeleton.section.toLowerCase() === section) ?? null
  )
}

/**
 * The five-line outline of a Writing section, read-only: the person confirms it as it stands, and
 * only then does the agent draft. Editing a line stays on the desktop's Writing page.
 */
export function PhoneInboxSkeletonSheet({
  entry,
  decision,
  api
}: PhoneInboxBodyProps): React.JSX.Element {
  useTranslation()
  const record = usePhoneInboxRecord(entry, loadSkeleton, api)
  const busy = decision.phase.name === 'busy'
  if (record.status !== 'ready') {
    return <PhoneInboxRecordState record={record} />
  }
  const skeleton = record.data
  const texts = savedLineTexts(skeleton)
  const fields = skeletonFields(skeleton).filter((field) => field.required || texts[field.key])
  const blocked = confirmDisabledReason(skeleton, {})
  const title = skeletonTitle(skeleton)
  return (
    <>
      <div className="space-y-4">
        {fields.map((field) => (
          <PhoneInboxField key={field.key} label={field.label}>
            {texts[field.key]?.trim() || (
              <span className="text-muted-foreground">
                {translate('web.phoneInbox.skeleton.empty', 'Not written yet')}
              </span>
            )}
          </PhoneInboxField>
        ))}
        {skeleton.notes.trim() ? (
          <PhoneInboxField label={translate('web.phoneInbox.skeleton.notes', 'Notes')}>
            {skeleton.notes}
          </PhoneInboxField>
        ) : null}
      </div>
      {skeleton.status === 'confirmed' ? (
        <PhoneInboxNotice tone="neutral">
          {translate(
            'web.phoneInbox.skeleton.alreadyConfirmed',
            'This outline is already confirmed'
          )}
        </PhoneInboxNotice>
      ) : blocked ? (
        <PhoneInboxNotice tone="neutral">
          {blocked}{' '}
          {translate(
            'web.phoneInbox.skeleton.editOnDesktop',
            'Write the missing lines on the desktop.'
          )}
        </PhoneInboxNotice>
      ) : null}
      <PhoneInboxActions busy={busy}>
        <PhoneInboxActionButton
          variant="default"
          busy={busy}
          working={busy}
          disabled={blocked !== null || skeleton.status === 'confirmed'}
          onClick={() =>
            void decision.send(
              { type: 'skeleton-confirm' },
              translate('research.chatCards.skeleton.confirmed', 'Confirmed the {{title}}', {
                title: title.toLowerCase()
              })
            )
          }
        >
          <Check aria-hidden />
          {translate('web.phoneInbox.skeleton.confirm', 'Confirm')}
        </PhoneInboxActionButton>
      </PhoneInboxActions>
    </>
  )
}
