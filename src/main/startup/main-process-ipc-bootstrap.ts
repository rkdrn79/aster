import { ipcMain } from 'electron'
import { ORCA_LAYOUT_OWNER_IS_MAIN } from '../../shared/layout-owner-switch'
import { placeUnshownLiveTerminalsBestEffort } from '../runtime/terminal/adoption/unshown-live-terminal-placement'
import { recoverLegacyWorkerTerminalsForRendererStartup } from './legacy-worker-renderer-recovery'
import { logStartupMilestone } from './startup-diagnostics'
import { mainProcessState as state } from './main-process-state'
import { resolveOsOpenedDocuments } from './os-opened-documents'
import {
  onStructuredAgentSessionsHeldChanged,
  structuredAgentSessionsHeld
} from '../native-chat/agent-session-wire/structured-agent-session-registry'
import { subscribeAgentSessionUploadRemoval } from '../native-chat/agent-session-attachments/agent-session-attachment-store-registry'
import { registerResearchRecordsIpcHandlers } from '../research/research-records-ipc'
import { registerResearchComputeIpcHandlers } from '../research/research-compute-ipc'
import { registerResearchLatexIpcHandlers } from '../research/research-latex-ipc'
import { registerResearchSynctexIpcHandlers } from '../research/research-synctex-ipc'
import { registerResearchProjectLayoutIpcHandlers } from '../research/research-project-layout-ipc'
import { registerResearchHarnessIpcHandlers } from '../research/research-harness-ipc'
import { registerResearchLoopStartIpcHandler } from '../research/research-harness-loop-ipc'
import { registerResearchWritingIpcHandlers } from '../research/research-writing-ipc'
import { registerResearchBriefIpcHandlers } from '../research/research-brief-ipc'
import { registerResearchFindingsIpcHandlers } from '../research/research-findings-ipc'
import { registerResearchMemoryIpcHandlers } from '../research/research-memory-ipc'
import { registerResearchProposalsIpcHandlers } from '../research/research-proposals-ipc'
import { registerResearchPlansIpcHandlers } from '../research/research-plans-ipc'
import { registerResearchRatingsIpcHandlers } from '../research/research-ratings-ipc'
import { registerResearchOrganizeIpcHandlers } from '../research/research-organize-ipc'
import { registerResearchMediaIpcHandlers } from '../research/research-media-ipc'
import { registerRemoteMediaIpcHandlers } from '../media/remote-media-ipc'
import { registerRemoteFileIpcHandlers } from '../media/remote-file-ipc'
import { registerResearchAnalysisIpcHandlers } from '../research/research-analysis-ipc'
import { registerConferenceDeadlinesIpcHandlers } from '../research/conference-deadlines-ipc'
import { registerResearchLibraryIpcHandlers } from '../research/research-library-ipc'
import { registerResearchOpenReviewIpcHandlers } from '../research/research-openreview-ipc'
import { registerResearchFiguresIpcHandlers } from '../research/research-figures-ipc'
import { registerFigureReferenceIpcHandlers } from '../research/research-figure-references-ipc'
import { registerResearchSlackIpcHandlers } from '../research/research-slack-ipc'
import { registerPhoneRelaySetupIpcHandlers } from '../research/phone-relay-setup-ipc'
import { installResearchRunIndexForHarness } from '../research/research-run-index'

export function registerMainProcessIpcHandlers(): void {
  // Before any handler runs harness code: its catalog reads go through the Run index.
  installResearchRunIndexForHarness()
  registerResearchRecordsIpcHandlers()
  registerResearchComputeIpcHandlers()
  registerResearchLatexIpcHandlers()
  registerResearchSynctexIpcHandlers()
  registerResearchProjectLayoutIpcHandlers()
  registerResearchHarnessIpcHandlers()
  registerResearchLoopStartIpcHandler()
  registerResearchWritingIpcHandlers()
  registerResearchBriefIpcHandlers()
  registerResearchFindingsIpcHandlers()
  registerResearchMemoryIpcHandlers()
  registerResearchProposalsIpcHandlers()
  registerResearchPlansIpcHandlers()
  registerResearchRatingsIpcHandlers()
  registerResearchOrganizeIpcHandlers()
  registerResearchMediaIpcHandlers()
  registerRemoteMediaIpcHandlers()
  registerRemoteFileIpcHandlers()
  registerResearchAnalysisIpcHandlers()
  registerConferenceDeadlinesIpcHandlers()
  registerResearchLibraryIpcHandlers()
  registerResearchOpenReviewIpcHandlers()
  registerResearchFiguresIpcHandlers()
  registerFigureReferenceIpcHandlers()
  registerResearchSlackIpcHandlers()
  registerPhoneRelaySetupIpcHandlers()
  ipcMain.handle('app:awaitFirstWindowStartupServices', async () => {
    await Promise.all([
      state.firstWindowStartupServicesReady,
      state.managedWslCliStartupBarrierReady
    ])
  })
  // Why separate from the first-window barrier: host Git needs the shell-PATH
  // generation and the managed WSL CLI registration, not a daemon PTY provider
  // or a hook-server bind. Bundling them made worktree hydration wait on a
  // terminal service it never calls.
  ipcMain.handle('app:awaitGitEnvironmentStartupBarrier', async () => {
    await Promise.all([state.shellPathReady, state.managedWslCliStartupBarrierReady])
  })
  ipcMain.handle('app:prepareTerminalStartupRestoration', async () => {
    await Promise.all([
      state.firstWindowStartupServicesReady,
      state.managedWslCliStartupBarrierReady
    ])
    await state.runtime?.prepareStructuredAgentSessionStartupRestoration()
  })
  // Whether this runtime holds a structured chat (a saved record or one a client created here), which
  // is when the renderer has chats of this machine's to mirror. Many non-chat paths build the host.
  ipcMain.handle('app:holdsStructuredAgentSessions', () => structuredAgentSessionsHeld())
  onStructuredAgentSessionsHeldChanged((held) => {
    const window = state.mainWindow
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('app:structuredAgentSessionsHeldChanged', held)
    }
  })
  // Why: drafts check their pastes once at restore; a sweep can remove one later in the run.
  subscribeAgentSessionUploadRemoval((uploadDir) => {
    const window = state.mainWindow
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('app:agentSessionUploadRemoved', uploadDir)
    }
  })
  ipcMain.handle('app:recoverLegacyWorkerTerminalsForRendererStartup', () =>
    recoverLegacyWorkerTerminalsForRendererStartup({
      firstWindowStartupServicesReady: state.firstWindowStartupServicesReady,
      managedWslCliStartupBarrierReady: state.managedWslCliStartupBarrierReady,
      localPtyProviderStartupReady: state.localPtyProviderStartupReady,
      reconcile: async () => {
        try {
          await state.runtime?.refreshRestoredOrchestrationAuthority()
          return await state.runtime?.reconcileLegacyWorkerTerminals({ materializeRenderer: true })
        } finally {
          // Switch point: main shows live terminals no pane shows, after workers take their panes,
          // even when that recovery failed: the window no longer adopts them itself.
          if (ORCA_LAYOUT_OWNER_IS_MAIN) {
            await placeUnshownLiveTerminalsBestEffort(state.runtime)
          }
        }
      },
      onDeferredRecoveryError: (error) => {
        console.warn('[orchestration] legacy worker provider-ready recovery failed', error)
      }
    })
  )
  // Why: the renderer pulls this once its ui:openSettings listener attaches, so a Settings request queued before mount isn't lost.
  ipcMain.handle('ui:consumePendingOpenSettings', (event) =>
    state.pendingOpenSettings.matches(event.sender.id, { consume: true })
  )
  ipcMain.handle('ui:consumePendingSkillShare', () => state.skillShareDeepLinks.consume())
  ipcMain.handle('ui:consumePendingChatLink', () => state.chatDeepLinks.consume())
  // Why: the renderer pulls this once its ui:openMarkdownFiles listener attaches, so a
  // cold-start "Open With" queued before mount still opens. The pull doubles as the proof
  // that the listener is live, which is what lets main start pushing.
  ipcMain.handle('ui:consumePendingMarkdownFileOpens', async () => {
    state.osDocumentOpenListenerReady = true
    const filePaths = state.osOpenedDocuments.consume()
    try {
      return await resolveOsOpenedDocuments(filePaths)
    } catch (error) {
      // Why restored: the renderer never received these, so a later mount must still get them.
      state.osOpenedDocuments.restore(filePaths)
      throw error
    }
  })
  ipcMain.handle(
    'app:startupDiagnostic',
    (_event, event: string, details?: Record<string, unknown>) => {
      if (!state.startupDiagnosticsEnabled || !event.startsWith('renderer-')) {
        return
      }
      logStartupMilestone(event, details && typeof details === 'object' ? details : {})
    }
  )
}
