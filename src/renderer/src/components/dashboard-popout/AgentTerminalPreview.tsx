import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ITheme, Terminal } from '@xterm/xterm'
import { useShallow } from 'zustand/react/shallow'
import { composeActiveTerminalTheme } from '@/components/terminal-pane/terminal-appearance'
import { useSystemPrefersDark } from '@/components/terminal-pane/use-system-prefers-dark'
import { TerminalKittyKeyboardModeTracker } from '../../../../shared/terminal-kitty-keyboard-mode-tracker'
import { replayPreviewConnectionSnapshot } from './preview-terminal-snapshot-replay'
import { useEffectiveMacOptionAsAlt } from '@/lib/keyboard-layout/use-effective-mac-option-as-alt'
import {
  buildPreviewAppearanceOptions,
  buildPreviewTerminalOptions,
  previewAdvertisesKittyKeyboard
} from './preview-terminal-options'
import { syncPreviewTerminalLigatures } from './preview-terminal-ligatures'
import type { DashboardCardTerminalInput } from '../../../../shared/dashboard-snapshot'
import { terminalPreviewUnavailableMessage } from './terminal-preview-unavailable-message'
import { getBuiltinTheme, resolveEffectiveTerminalAppearance } from '@/lib/terminal-theme'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { translate } from '@/i18n/i18n'
import { createPreviewGridClaim } from './preview-grid-claim'
import { createPreviewBoxFit } from './preview-terminal-box-fit'
import {
  openStandaloneTerminal,
  type StandaloneTerminal
} from '../standalone-terminal/open-standalone-terminal'
import type { TerminalPreviewDataPayload } from '../../../../shared/terminal-preview'
import { terminalPreviewApiFor } from './terminal-preview-api'

const PREVIEW_SCROLLBACK_ROWS = 24
// Preview snapshots bound history; pane scrollback would only cost memory.
const PREVIEW_SCROLLBACK_BUFFER_ROWS = 1000
const FALLBACK_COLS = 80
const FALLBACK_ROWS = 24
const RESYNC_RETRY_DELAY_MS = 150
// Below this the text is hard to read, so the preview says why and offers to fit.
const SCALED_NOTICE_BELOW = 0.9
// A frame that must be scaled is held back this long for the grid claim to land first.
const SHARP_FRAME_WAIT_MS = 1_200

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Live interactive view of an agent's terminal, streaming from the main
 * process's per-PTY headless emulator. On open it claims the PTY grid for the
 * dialog's own box (see createPreviewGridClaim), so the terminal renders
 * properly sized rather than scaled. The terminal itself is always created at
 * the PTY's REAL cols/rows, and when someone else owns the grid (a phone, a
 * host reclaim) createPreviewBoxFit scales the oversized frame down. Keystrokes
 * pass through to the PTY; DOM renderer so it never grabs a WebGL context.
 */
export function AgentTerminalPreview({
  ptyId,
  terminalInput = null,
  className,
  scrollbackRows = PREVIEW_SCROLLBACK_ROWS,
  onTerminal,
  onCommand
}: {
  ptyId: string
  /** Host-input facts relayed with the card; null routes bytes by client OS. */
  terminalInput?: DashboardCardTerminalInput | null
  className?: string
  /** How many rows above the screen the first snapshot carries (a panel wants more than a peek). */
  scrollbackRows?: number
  /** The live xterm once it is open (null when it goes away), for find, copy and save. */
  onTerminal?: (terminal: Terminal | null) => void
  /** Find and clear chords typed in the terminal; without it they are swallowed. */
  onCommand?: (command: 'search' | 'clear') => void
}): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)
  const scrollbackRowsRef = useRef(scrollbackRows)
  const onTerminalRef = useRef(onTerminal)
  const onCommandRef = useRef(onCommand)
  const claimRef = useRef<{ claimNow: () => void } | null>(null)
  // The scale the frame is shown at (1 = full size), for the "fit to this panel" notice.
  const [scale, setScale] = useState(1)
  const [frameShown, setFrameShown] = useState(false)
  const settings = useAppStore((state) => state.settings)
  const systemPrefersDark = useSystemPrefersDark()
  const macOptionAsAlt = useEffectiveMacOptionAsAlt(settings?.terminalMacOptionAsAlt)
  // Why: keys and appearance must read live values without remounting the
  // terminal (a remount reconnects the pty and repaints from a new snapshot).
  const settingsRef = useRef(settings)
  const macOptionAsAltRef = useRef(macOptionAsAlt)
  const terminalInputRef = useRef(terminalInput)
  const { terminalTheme: composedTheme, terminalMode } = useMemo(() => {
    if (!settings) {
      return { terminalTheme: null, terminalMode: 'dark' as const }
    }
    const appearance = resolveEffectiveTerminalAppearance(settings, systemPrefersDark)
    const theme = composeActiveTerminalTheme(
      appearance.theme ?? getBuiltinTheme(appearance.themeName),
      settings
    )
    return { terminalTheme: theme, terminalMode: appearance.mode }
  }, [settings, systemPrefersDark])
  // Settings arrive as cloned snapshots; compare theme values before reconnecting.
  const retainTheme = useShallow((theme: ITheme | null) => theme)
  const terminalTheme = retainTheme(composedTheme)
  const terminalMinimumContrastRatio = settings?.terminalMinimumContrastRatio
  // A null snapshot means no serializer knows this pty (it died or was never
  // spawned this session) — say so instead of painting a silent blank terminal.
  const [ptyGone, setPtyGone] = useState(false)

  // Why: refs are seeded at first render and refreshed on commit — assigning
  // during render trips react-compiler. Layout, not passive: xterm's keydown is
  // a native listener, so React would not flush a passive effect before the
  // next keystroke and a just-relayed profile could miss it.
  useLayoutEffect(() => {
    settingsRef.current = settings
    macOptionAsAltRef.current = macOptionAsAlt
    terminalInputRef.current = terminalInput
    scrollbackRowsRef.current = scrollbackRows
    onTerminalRef.current = onTerminal
    onCommandRef.current = onCommand
  }, [settings, macOptionAsAlt, terminalInput, scrollbackRows, onTerminal, onCommand])

  // Font changes retain the replay-driven fit, grid claim and input-owner reset.
  useEffect(() => {
    setPtyGone(false)
    setScale(1)
    const container = containerRef.current
    if (!container) {
      return
    }
    let disposed = false
    let standalone: StandaloneTerminal | null = null
    let terminal: Terminal | null = null
    let offData: (() => void) | null = null
    const previewApi = terminalPreviewApiFor(ptyId)
    // Why one read: the xterm's advertisement and its mirror must never disagree.
    const mountTerminalInput = terminalInputRef.current
    // Why: mirrors the pane's tracker — the policy needs the flags the TUI
    // negotiated, and this preview parses the same output stream the pane does.
    const kittyKeyboardModes = new TerminalKittyKeyboardModeTracker({
      kittyKeyboard: previewAdvertisesKittyKeyboard(mountTerminalInput)
    })
    let refreshInFlight = false
    let refreshAgain = false
    let retryTimer: ReturnType<typeof setTimeout> | null = null
    const pendingLivePayloads: Extract<TerminalPreviewDataPayload, { type: 'data' }>[] = []

    // Why held back: the terminal opens at the PTY's own grid and the claim for this box lands a
    // moment later, so a frame that must be scaled would flash small before it snaps to size.
    let sharpFrameShown = false
    const showFrame = (): void => {
      if (!sharpFrameShown) {
        sharpFrameShown = true
        container.style.visibility = ''
        setFrameShown(true)
      }
    }
    setFrameShown(false)
    container.style.visibility = 'hidden'
    const sharpFrameTimer = setTimeout(showFrame, SHARP_FRAME_WAIT_MS)
    const boxFit = createPreviewBoxFit({
      container,
      getTerminal: () => terminal,
      onScale: (next) => {
        if (next >= 1) {
          showFrame()
        } else if (next < SCALED_NOTICE_BELOW) {
          gridClaim.reclaimIfScaled()
        }
        setScale(Math.round(next * 100) / 100)
      }
    })

    const gridClaim = createPreviewGridClaim({
      ptyId,
      container,
      getTerminal: () => terminal,
      // Why only a failed claim: a landed one repaints the frame at the new grid, which shows it.
      onSettled: (applied) => {
        if (!applied) {
          showFrame()
        }
      }
    })
    claimRef.current = gridClaim
    // Box growth/shrink (window resize) changes the reachable grid.
    const boxResizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            boxFit.schedule()
            gridClaim.schedule()
          })
    if (container.parentElement) {
      boxResizeObserver?.observe(container.parentElement)
    }
    boxResizeObserver?.observe(container)

    const writeReplayed = (chunk: string, onDone?: () => void, live = false): void => {
      standalone?.write(chunk, {
        live,
        onDone: () => {
          boxFit.schedule()
          onDone?.()
        }
      })
    }

    const writeLive = (payload: Extract<TerminalPreviewDataPayload, { type: 'data' }>): void => {
      if (!terminal) {
        pendingLivePayloads.push(payload)
        return
      }
      writeReplayed(
        payload.data,
        () => {
          if (!disposed) {
            void previewApi.ack(ptyId, payload.bytes)
          }
        },
        true
      )
    }

    const replayConnection = (
      connection: Awaited<ReturnType<typeof previewApi.connect>>,
      replaceExisting: boolean,
      requestRefresh: () => void
    ): void => {
      const snap = connection.snapshot!
      if (!terminal) {
        standalone = openStandaloneTerminal({
          container,
          options: buildPreviewTerminalOptions({
            settings: settingsRef.current,
            terminalInput: mountTerminalInput,
            macOptionIsMeta: macOptionAsAltRef.current === 'true',
            theme: terminalTheme,
            themeMode: terminalMode,
            cols: clamp(snap.cols ?? FALLBACK_COLS, 2, 500),
            rows: clamp(snap.rows ?? FALLBACK_ROWS, 2, 200),
            scrollback: PREVIEW_SCROLLBACK_BUFFER_ROWS
          }),
          kittyKeyboardModes,
          sessionKey: ptyId,
          sendInput: (data) => previewApi.input(ptyId, data),
          answersQueries: false,
          getSettings: () => settingsRef.current,
          getMacOptionAsAlt: () => macOptionAsAltRef.current,
          getTerminalInput: () => terminalInputRef.current,
          onCommand: (command) => onCommandRef.current?.(command)
        })
        if (!standalone) {
          return
        }
        terminal = standalone.terminal
        terminalRef.current = terminal
        onTerminalRef.current?.(terminal)
      } else if (replaceExisting) {
        // Why: keep the old frame visible during capture, then atomically replace it once the authoritative snapshot arrives.
        terminal.resize(
          clamp(snap.cols ?? FALLBACK_COLS, 2, 500),
          clamp(snap.rows ?? FALLBACK_ROWS, 2, 200)
        )
        terminal.reset()
      }
      replayPreviewConnectionSnapshot({
        snapshot: snap,
        replay: connection.replay,
        kittyKeyboardModes,
        write: (chunk, live) => writeReplayed(chunk, undefined, live)
      })
      for (const payload of pendingLivePayloads.splice(0)) {
        writeLive(payload)
      }
      if (connection.resyncRequired) {
        refreshAgain = false
        // Why: sustained output can overflow every capture; delay retries so recovery cannot spin two serializations per event-loop turn.
        writeReplayed('', () => {
          if (disposed || retryTimer) {
            return
          }
          retryTimer = setTimeout(() => {
            retryTimer = null
            requestRefresh()
          }, RESYNC_RETRY_DELAY_MS)
        })
      } else if (refreshAgain) {
        refreshAgain = false
        // Queue behind every replay write so replacement never clears a half-parsed frame.
        writeReplayed('', requestRefresh)
      }
      boxFit.schedule()
      gridClaim.schedule()
      terminal.focus()
    }

    const releaseTerminal = (): void => {
      offData?.()
      offData = null
      standalone?.dispose()
      standalone = null
      terminal = null
      terminalRef.current = null
      onTerminalRef.current?.(null)
      void previewApi.unsubscribe(ptyId)
    }

    const setup = async (replaceExisting = false): Promise<void> => {
      if (refreshInFlight) {
        refreshAgain = true
        return
      }
      refreshInFlight = true
      // Why: a failed or absent transport must show the unavailable message, not a blank dialog.
      const connection = await previewApi
        .connect(ptyId, { scrollbackRows: scrollbackRowsRef.current })
        .catch(() => null)
      if (disposed) {
        return
      }
      if (!connection?.snapshot) {
        refreshInFlight = false
        setPtyGone(true)
        releaseTerminal()
        return
      }
      refreshInFlight = false
      if (!connection.resyncRequired && retryTimer) {
        clearTimeout(retryTimer)
        retryTimer = null
      }
      replayConnection(connection, replaceExisting, () => void setup(true))
    }

    offData = previewApi.onData((payload) => {
      if (payload.ptyId !== ptyId) {
        return
      }
      if (payload.type === 'resync') {
        void setup(true)
        return
      }
      writeLive(payload)
    })

    void setup()

    return () => {
      disposed = true
      clearTimeout(sharpFrameTimer)
      container.style.visibility = ''
      claimRef.current = null
      boxFit.dispose()
      if (retryTimer) {
        clearTimeout(retryTimer)
      }
      gridClaim.dispose()
      boxResizeObserver?.disconnect()
      releaseTerminal()
    }
  }, [
    ptyId,
    terminalTheme,
    terminalMode,
    terminalMinimumContrastRatio,
    settings?.terminalFontSize,
    settings?.terminalFontFamily,
    settings?.terminalFontWeight,
    settings?.terminalFontWeightBold,
    settings?.terminalLineHeight,
    settings?.terminalLigatures
  ])

  // Why: a PTY has one grid. The window the person comes back to takes it for its own box (another
  // window's view of the same terminal may have claimed it meanwhile), so the size follows the
  // window in use; a hidden view measures no box and claims nothing.
  useEffect(() => {
    const onFocus = (): void => claimRef.current?.claimNow()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [])

  // Why: appearance settings must land on the open terminal, and the OS input
  // source can flip Option-as-Alt with no settings change at all. A remount
  // would reconnect the pty and repaint the agent's screen from a new snapshot.
  useEffect(() => {
    const terminal = terminalRef.current
    if (!terminal) {
      return
    }
    Object.assign(
      terminal.options,
      buildPreviewAppearanceOptions(settings, macOptionAsAlt === 'true')
    )
    syncPreviewTerminalLigatures(terminal, settings)
  }, [settings, macOptionAsAlt])

  return (
    // Why: a size FIXED by the viewport (not shrink-to-fit) + overflow-hidden
    // keeps the dialog stable no matter how wide/tall the pane's serialized
    // buffer is. The terminal keeps the pane's true dimensions and is scaled/
    // clipped to fit; createPreviewBoxFit anchors the end that shows the cursor.
    <div
      className={cn(
        'relative h-[calc(100vh-140px)] w-full overflow-hidden bg-background p-1.5',
        className
      )}
      style={terminalTheme?.background ? { backgroundColor: terminalTheme.background } : undefined}
    >
      {ptyGone ? (
        <div className="absolute inset-0 flex items-center justify-center px-2.5 py-8 text-center text-[11px] text-muted-foreground">
          {terminalPreviewUnavailableMessage({ ptyId })}
        </div>
      ) : null}
      <div
        aria-hidden={ptyGone || undefined}
        className={cn('flex h-full w-full items-end overflow-hidden', ptyGone && 'invisible')}
      >
        <div ref={containerRef} className="origin-bottom-left" />
      </div>
      {!ptyGone && frameShown && scale < SCALED_NOTICE_BELOW ? (
        <button
          type="button"
          className="absolute right-2 bottom-2 rounded-md border border-border bg-popover/95 px-2 py-1 text-xs text-muted-foreground shadow-floating backdrop-blur-sm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          title={translate(
            'components.terminalPreview.scaledHint',
            'Another view holds this terminal at a larger size, so the text is scaled down. Fit it to this panel.'
          )}
          onClick={() => claimRef.current?.claimNow()}
        >
          {translate('components.terminalPreview.scaledFit', 'Scaled to {{percent}}% · Fit', {
            percent: Math.round(scale * 100)
          })}
        </button>
      ) : null}
    </div>
  )
}
