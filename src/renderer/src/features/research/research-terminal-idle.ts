import { isRemoteRuntimePtyId } from '../../../../shared/remote-runtime-pty-id'
import { inspectRuntimeTerminalProcess } from '@/runtime/runtime-terminal-inspection'

/** `unknown` is a host that cannot say (an older server, a lost link): treated as not safe to type into. */
export type ShellIdleState = 'idle' | 'busy' | 'unknown'

/**
 * Whether the shell under a PTY is sitting at its prompt, so a key sent to it (Ctrl+L) reaches the
 * shell and never a program running in front of it. This computer reads its own process table. A
 * server reports what it observed on its own tty, read the way its close guards read it: a live
 * observation whose foreground is the shell is idle. Anything the server cannot say (an older
 * server, a lost link, an unreadable process table) is unknown.
 */
export async function shellIdleState(ptyId: string): Promise<ShellIdleState> {
  try {
    if (!isRemoteRuntimePtyId(ptyId)) {
      return (await window.api.pty.hasChildProcesses(ptyId)) ? 'busy' : 'idle'
    }
    const inspection = await inspectRuntimeTerminalProcess(ptyId)
    if (
      inspection.verdict === 'unverifiable' ||
      inspection.foregroundProcessEvidence?.verdict !== 'live' ||
      inspection.childProcessEvidence === 'unverifiable'
    ) {
      return 'unknown'
    }
    const children =
      inspection.childProcessEvidence === 'children' ||
      (inspection.childProcessEvidence === undefined && inspection.hasChildProcesses)
    return children ? 'busy' : 'idle'
  } catch {
    return 'unknown'
  }
}
