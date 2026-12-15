import { translate } from '@/i18n/i18n'
import { getDiskBaselineSignature } from '../../../../shared/disk-baseline-signature'
import {
  FILE_WRITE_IF_UNCHANGED_METHOD,
  parseFileWriteResult
} from '../../../../shared/file-write-disk-precondition'
import type { ResearchClaimAudit } from '../../../../shared/research/research-harness-results'
import {
  applyClaimTextUpdate,
  claimTextUpdate
} from '@/features/research/research-claims-text-update'
import type { PhoneInboxHostApi } from './phone-inbox-host-api'

/** The line after the write, or why nothing was written: the desktop's own sentences. */
export type PhoneClaimUpdateResult = { ok: true } | { ok: false; message: string }

const fail = (message: string): PhoneClaimUpdateResult => ({ ok: false, message })

/**
 * A manuscript path inside the workspace: the claim's project-relative file, no `..`, no absolute
 * path, and a `.tex` file. Null when it is none of those.
 */
export function claimManuscriptPath(file: string): string | null {
  const path = file.trim().replace(/^(?:\.\/)+/, '')
  if (
    !path ||
    path.startsWith('/') ||
    /^[A-Za-z]:[\\/]/.test(path) ||
    path.includes('\\') ||
    path.split('/').includes('..') ||
    !path.toLowerCase().endsWith('.tex')
  ) {
    return null
  }
  return path
}

function failureText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/**
 * Writes the Run's current value into the claim's line of the paper, on the server that owns the
 * project, as the desktop does: read the `.tex`, rewrite that one line, and write it back only if
 * the file still holds what was read (`files.writeIfUnchanged`). The claim is re-recorded
 * afterwards by the sheet's own bound answer (`researchClaims.refresh`), never here.
 */
export async function updateClaimTextOnHost(input: {
  api: PhoneInboxHostApi
  hostId: string
  worktreeId: string
  claim: ResearchClaimAudit
}): Promise<PhoneClaimUpdateResult> {
  const { api, hostId, claim } = input
  const update = claimTextUpdate(claim)
  if (!update) {
    return fail(
      translate(
        'web.phoneInbox.claim.noRunValue',
        'This claim has no Run value to write into the paper.'
      )
    )
  }
  const relativePath = claimManuscriptPath(update.file)
  if (!relativePath) {
    return fail(
      translate(
        'web.phoneInbox.claim.chooseTex',
        'Choose a .tex file inside the project workspace.'
      )
    )
  }
  const worktree = `id:${input.worktreeId}`
  let content: string
  try {
    const preview = await api.call<{ content?: unknown; isBinary?: unknown }>(
      hostId,
      'files.readPreview',
      { worktree, relativePath }
    )
    if (typeof preview.content !== 'string' || preview.isBinary === true) {
      return fail(
        translate(
          'web.phoneInbox.claim.notText',
          '{{file}} is not a text file. Open it to edit by hand.',
          { file: relativePath }
        )
      )
    }
    content = preview.content
  } catch (cause) {
    if (cause instanceof Error && /file_too_large/.test(cause.message)) {
      return fail(
        translate(
          'web.phoneInbox.claim.tooLarge',
          '{{file}} is too large to change from the phone. Open it in the editor.',
          { file: relativePath }
        )
      )
    }
    throw cause
  }
  const next = applyClaimTextUpdate(content, update)
  if (next === null) {
    return fail(
      translate(
        'web.phoneInbox.claim.lineChanged',
        'Line {{line}} of {{file}} no longer states this number. Open it to edit by hand.',
        { line: update.line, file: relativePath }
      )
    )
  }
  try {
    const written = parseFileWriteResult(
      await api.call(hostId, FILE_WRITE_IF_UNCHANGED_METHOD, {
        worktree,
        relativePath,
        content: next,
        diskPrecondition: { expectedSignature: getDiskBaselineSignature(content) }
      })
    )
    if (!written.ok) {
      return fail(
        translate(
          'web.phoneInbox.claim.fileChanged',
          '{{file}} changed while updating. Re-check and try again.',
          { file: relativePath }
        )
      )
    }
  } catch (cause) {
    return fail(failureText(cause))
  }
  return { ok: true }
}
