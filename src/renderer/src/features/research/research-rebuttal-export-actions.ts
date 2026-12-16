// The Rebuttal page's ways to take replies out: copy one reply, copy every reply, or save every
// reply as one Markdown or text file on this Mac. A reply with a problem still goes out, and the
// toast says what to look at.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import {
  assembleAllReplies,
  assembleGeneralResponse
} from '../../../../research-harness/research-rebuttal-assemble.mjs'
import { runDownloadWithToast } from './research-figure-download'
import {
  buildRebuttalExport,
  rebuttalExportIssueLines,
  type RebuttalExport,
  type RebuttalExportFormat
} from './research-rebuttal-export'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'
import { copyTextWithToast, saveTextToComputer } from './research-save-to-computer'

function nothingToExport(): void {
  toast.info(translate('research.rebuttal.export.nothing', 'No replies written yet'), {
    description: translate(
      'research.rebuttal.export.nothingHint',
      'Write or draft a reply first, then export.'
    )
  })
}

function warnAboutIssues(built: RebuttalExport): void {
  if (!built.issues.length) {
    return
  }
  toast.warning(
    translate(
      'research.rebuttal.export.issuesToast',
      '{{count}} replies need a look before you post',
      {
        count: built.issues.length,
        defaultValue_one: '{{count}} reply needs a look before you post'
      }
    ),
    { description: rebuttalExportIssueLines(built.issues).join('\n') }
  )
}

/** One reviewer's whole reply (the latest round) as it would be posted. */
export function copyReviewerReply(snapshot: RebuttalSnapshot, reviewerId: string): void {
  const own = assembleAllReplies(snapshot.bundle).filter((reply) => reply.reviewer === reviewerId)
  const text = own.reduce((latest, reply) => (reply.round >= latest.round ? reply : latest), {
    round: 0,
    text: ''
  }).text
  if (!text.trim()) {
    nothingToExport()
    return
  }
  void copyTextWithToast(
    text,
    translate('research.rebuttal.export.replyTo', 'reply to {{id}}', { id: reviewerId })
  )
}

export function copyGeneralResponse(snapshot: RebuttalSnapshot): void {
  const { text } = assembleGeneralResponse(snapshot.bundle)
  if (!text.trim()) {
    nothingToExport()
    return
  }
  void copyTextWithToast(
    text,
    translate('research.rebuttal.export.generalResponse', 'general response')
  )
}

/** Every reply, copied as Markdown. */
export async function copyAllReplies(snapshot: RebuttalSnapshot): Promise<void> {
  const built = buildRebuttalExport(snapshot.bundle, 'markdown')
  if (!built) {
    nothingToExport()
    return
  }
  if (
    await copyTextWithToast(
      built.text,
      translate('research.rebuttal.export.allReplies', 'all replies')
    )
  ) {
    warnAboutIssues(built)
  }
}

/** Every reply, saved as one file where the person picks (the last folder used, first ~/Downloads). */
export async function saveAllReplies(
  snapshot: RebuttalSnapshot,
  format: RebuttalExportFormat
): Promise<void> {
  const built = buildRebuttalExport(snapshot.bundle, format)
  if (!built) {
    nothingToExport()
    return
  }
  let saved = false
  await runDownloadWithToast(async () => {
    const result = await saveTextToComputer(
      built.text,
      built.fileName,
      format === 'markdown' ? 'text/markdown;charset=utf-8' : 'text/plain;charset=utf-8'
    )
    saved = !result.canceled
    return result
  })
  if (saved) {
    warnAboutIssues(built)
  }
}
