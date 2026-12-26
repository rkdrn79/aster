import {
  DOC_PREVIEW_LOAD_FAILURE_CHANNEL,
  type DocPreviewFailure,
  type DocPreviewLoadProgress
} from '../../shared/doc-preview-scheme'
import { docPreviewGrantHost } from './doc-preview-grant-hosts'

type DocPreviewShellMessage = DocPreviewFailure | DocPreviewLoadProgress

type DocPreviewFailureSink = {
  send: (channel: string, payload: DocPreviewShellMessage) => void
  isDestroyed?: () => boolean
}

let failureSink: DocPreviewFailureSink | null = null

export function setDocPreviewFailureSink(sink: DocPreviewFailureSink | null): void {
  failureSink = sink
}

/**
 * The preview shell cannot read the guest's HTTP status, and a 4xx body renders as
 * if it were the document. Pushing the reason lets the shell replace that with a
 * localized notice for the failure the user actually hit.
 */
export function publishDocPreviewFailure(failure: DocPreviewFailure): void {
  sendToDocPreviewShell(DOC_PREVIEW_LOAD_FAILURE_CHANNEL, failure)
}

/** Delivers an out-of-band message about a grant to the window showing that preview. */
export function sendToDocPreviewShell(channel: string, message: DocPreviewShellMessage): void {
  // Why the grant's own window first: a project window's preview is not the main window's.
  const sink = docPreviewGrantHost(message.grantId) ?? failureSink
  // Why: a read can outlive the window that asked for it, and sending into torn-down
  // WebContents throws — an unreadable asset must not take the protocol handler with it.
  if (!sink || sink.isDestroyed?.()) {
    return
  }
  try {
    sink.send(channel, message)
  } catch {
    if (sink === failureSink) {
      failureSink = null
    }
  }
}
