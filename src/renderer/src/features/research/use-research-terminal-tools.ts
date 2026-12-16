import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Terminal } from '@xterm/xterm'
import { SearchAddon } from '@xterm/addon-search'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { saveBlobToComputer } from '@/lib/image-save-copy'
import { dispatchZoomLevelChanged } from '@/lib/zoom-events'
import { isRemoteRuntimePtyId } from '../../../../shared/remote-runtime-pty-id'
import { readTerminalClipboardSelection } from '@/components/terminal-pane/terminal-clipboard-selection-text'
import type { SearchState } from '@/components/terminal-pane/terminal-keyboard-shortcut-matching'
import { shellIdleState } from './research-terminal-idle'
import {
  steppedTerminalFontSize,
  terminalOutputFileName,
  terminalOutputText
} from './research-terminal-output'

export type ResearchTerminalTools = {
  terminal: Terminal | null
  searchAddon: SearchAddon | null
  searchStateRef: React.RefObject<SearchState>
  hasSelection: boolean
  findOpen: boolean
  /** Hand to the preview's `onTerminal`. */
  attach: (terminal: Terminal | null) => void
  /** Hand to the preview's `onCommand` for the find and clear chords. */
  runCommand: (command: 'search' | 'clear') => void
  openFind: () => void
  closeFind: () => void
  copy: () => void
  paste: () => void
  selectAll: () => void
  clear: () => void
  saveOutput: () => void
  zoom: (direction: 'in' | 'out' | 'reset') => void
}

/**
 * What a person expects of a terminal beside the chat, on top of the live preview: copy, paste,
 * select all, find, clear, save the output to a file, and its own text size.
 */
export function useResearchTerminalTools(args: {
  ptyId: string | null
  label: string
}): ResearchTerminalTools {
  const { ptyId, label } = args
  const [terminal, setTerminal] = useState<Terminal | null>(null)
  const [searchAddon, setSearchAddon] = useState<SearchAddon | null>(null)
  const [hasSelection, setHasSelection] = useState(false)
  const [findOpen, setFindOpen] = useState(false)
  const addonRef = useRef<SearchAddon | null>(null)
  const searchStateRef = useRef<SearchState>({ query: '', caseSensitive: false, regex: false })

  const attach = useCallback((next: Terminal | null) => {
    addonRef.current?.dispose()
    addonRef.current = null
    if (next) {
      const addon = new SearchAddon()
      next.loadAddon(addon)
      addonRef.current = addon
    }
    setTerminal(next)
    setSearchAddon(addonRef.current)
    setHasSelection(false)
    if (!next) {
      setFindOpen(false)
    }
  }, [])

  useEffect(() => {
    if (!terminal) {
      return
    }
    const subscription = terminal.onSelectionChange(() => setHasSelection(terminal.hasSelection()))
    return () => subscription.dispose()
  }, [terminal])

  const closeFind = useCallback(() => {
    setFindOpen(false)
    terminal?.focus()
  }, [terminal])
  const openFind = useCallback(() => setFindOpen(true), [])

  const copy = useCallback(() => {
    if (!terminal) {
      return
    }
    const selection = readTerminalClipboardSelection(terminal)
    if (selection) {
      void window.api.ui.writeTerminalClipboardText(selection).catch(() => undefined)
    }
    terminal.focus()
  }, [terminal])

  const paste = useCallback(() => {
    if (!terminal) {
      return
    }
    void window.api.ui
      .readClipboardText()
      .then((text) => {
        if (text) {
          terminal.paste(text)
        }
      })
      .catch(() => undefined)
      .finally(() => terminal.focus())
  }, [terminal])

  const selectAll = useCallback(() => {
    terminal?.selectAll()
    terminal?.focus()
  }, [terminal])

  const clear = useCallback(() => {
    if (!terminal) {
      return
    }
    terminal.clear()
    terminal.focus()
    if (!ptyId) {
      return
    }
    // Why a Ctrl+L only for an idle shell: it clears the shell's own screen too, so a later
    // repaint from its snapshot does not bring the old output back, and it never reaches a
    // program that is still running. A server's shell gets it only when the server says it is idle.
    const remote = isRemoteRuntimePtyId(ptyId)
    void shellIdleState(ptyId).then((state) => {
      if (state === 'idle') {
        terminal.input('\x0c')
      } else if (remote) {
        toast.message(
          state === 'busy'
            ? translate(
                'research.panels.terminal.clearedViewBusy',
                "Cleared this view only: a program is running, so the server's screen was not touched."
              )
            : translate(
                'research.panels.terminal.clearedViewOnly',
                "Cleared this view only: this server can't tell whether its shell is idle."
              ),
          { id: 'research-terminal-clear' }
        )
      }
    })
  }, [ptyId, terminal])

  const saveOutput = useCallback(() => {
    if (!terminal) {
      return
    }
    const text = terminalOutputText(terminal)
    if (!text) {
      toast.message(translate('research.panels.terminal.nothingToSave', 'No output to save yet'))
      return
    }
    void saveBlobToComputer(
      new Blob([text], { type: 'text/plain;charset=utf-8' }),
      terminalOutputFileName(label)
    )
      .then((result) => {
        if (!result.canceled) {
          toast.success(
            translate('research.panels.terminal.saved', 'Saved to {{path}}', {
              path: result.destinationPath
            })
          )
        }
      })
      .catch((error: unknown) =>
        toast.error(translate('research.panels.terminal.saveFailed', "Couldn't save the output"), {
          description: error instanceof Error ? error.message : undefined
        })
      )
  }, [label, terminal])

  const zoom = useCallback(
    (direction: 'in' | 'out' | 'reset') => {
      if (!terminal) {
        return
      }
      const base = useAppStore.getState().settings?.terminalFontSize ?? 14
      const current = terminal.options.fontSize ?? base
      const next = steppedTerminalFontSize(current, direction, base)
      terminal.options.fontSize = next
      dispatchZoomLevelChanged('terminal', Math.round((next / base) * 100))
    },
    [terminal]
  )

  const runCommand = useCallback(
    (command: 'search' | 'clear') => {
      if (command === 'search') {
        openFind()
      } else {
        clear()
      }
    },
    [clear, openFind]
  )

  // Why focus-owned: ⌘+ and ⌘− belong to the terminal only while it has the keyboard; elsewhere
  // they still zoom the app. The main process sends one event for both.
  useEffect(() => {
    if (!terminal) {
      return
    }
    return window.api.ui.onTerminalZoom((direction) => {
      const active = document.activeElement
      if (terminal.element && active && terminal.element.contains(active)) {
        zoom(direction)
      }
    })
  }, [terminal, zoom])

  return {
    terminal,
    searchAddon,
    searchStateRef,
    hasSelection,
    findOpen,
    attach,
    runCommand,
    openFind,
    closeFind,
    copy,
    paste,
    selectAll,
    clear,
    saveOutput,
    zoom
  }
}
