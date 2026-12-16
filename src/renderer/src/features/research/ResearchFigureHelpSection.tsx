import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { translate } from '@/i18n/i18n'
import { useFigureEditorHandle } from './research-figure-editor-handle'
import {
  FIGURE_PAGE_SHORTCUTS,
  useFigureCanvasHelp,
  type FigureHelpShortcut
} from './research-figure-shortcuts'

const NO_SUBSCRIPTION = (): (() => void) => () => undefined

/**
 * The help rows are registered with their English text when the modules load, before the language
 * is known; this turns each into the current language when the dialog draws it.
 */
export function helpLabel(label: string): string {
  switch (label) {
    case 'Ask about the selection':
      return translate('research.figures.help.ask', 'Ask about the selection')
    case 'Generate in an area':
      return translate('research.figures.help.generate', 'Generate in an area')
    case 'Export':
      return translate('research.figures.help.export', 'Export')
    case 'Use in paper':
      return translate('research.figures.help.paper', 'Use in paper')
    case 'Show or hide the side panel':
      return translate('research.figures.help.side', 'Show or hide the side panel')
    case 'Focus mode':
      return translate('research.figures.help.focus', 'Focus mode')
    case 'Fit the page in view':
      return translate('research.figures.help.fitPage', 'Fit the page in view')
    case 'Fit the selection in view':
      return translate('research.figures.help.fitSelection', 'Fit the selection in view')
    case 'Save and export':
      return translate('research.figures.help.save', 'Save and export')
    case 'New math label (Enter edits the selected one)':
      return translate(
        'research.figures.help.math',
        'New math label (Enter edits the selected one)'
      )
    case 'Insert a part (/ searches)':
      return translate('research.figures.help.insert', 'Insert a part (/ searches)')
    case 'Show or hide the Inspector':
      return translate('research.figures.help.inspector', 'Show or hide the Inspector')
    case 'Nudge 1 pt (Shift: 8 pt)':
      return translate('research.figures.help.nudge', 'Nudge 1 pt (Shift: 8 pt)')
    case 'Clear the drawing, keeping the page: figure menu':
      return translate(
        'research.figures.help.clear',
        'Clear the drawing, keeping the page: figure menu'
      )
    case 'Select same look (boxes, arrows or labels)':
      return translate(
        'research.figures.help.selectSame',
        'Select same look (boxes, arrows or labels)'
      )
    case 'Copy style (box, line and label apart)':
      return translate('research.figures.help.copyStyle', 'Copy style (box, line and label apart)')
    case 'Paste style onto the selection':
      return translate('research.figures.help.pasteStyle', 'Paste style onto the selection')
    case 'Lock or unlock (clicks pass through)':
      return translate('research.figures.help.lock', 'Lock or unlock (clicks pass through)')
    case 'Duplicate; again repeats the last move':
      return translate('research.figures.help.duplicate', 'Duplicate; again repeats the last move')
    case 'Select inside a group (deepest)':
      return translate('research.figures.help.groupDeep', 'Select inside a group (deepest)')
    case 'Into the selected group / out of it':
      return translate('research.figures.help.groupInOut', 'Into the selected group / out of it')
    case 'Double-click: one level into a group':
      return translate('research.figures.help.groupDouble', 'Double-click: one level into a group')
    default: {
      const step = /^Text ([\d.]+) pt bigger \/ smaller$/.exec(label)
      return step
        ? translate('research.figures.help.textStep', 'Text {{step}} pt bigger / smaller', {
            step: step[1]
          })
        : label
    }
  }
}

function helpKey(key: string): string {
  return key === 'Click'
    ? translate('research.figures.help.keyClick', 'Click')
    : key === 'Double-click'
      ? translate('research.figures.help.keyDoubleClick', 'Double-click')
      : key
}

function Island({
  title,
  entries
}: {
  title: string
  entries: readonly FigureHelpShortcut[]
}): React.JSX.Element {
  return (
    <div className="HelpDialog__island">
      <h4 className="HelpDialog__island-title">{title}</h4>
      <div className="HelpDialog__island-content">
        {entries.map((entry) => (
          <div key={entry.label} className="HelpDialog__shortcut">
            <div>{helpLabel(entry.label)}</div>
            <div className="HelpDialog__key-container">
              {entry.keys.map((key) => (
                <kbd key={key} className="HelpDialog__key">
                  {helpKey(key)}
                </kbd>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Excalidraw's row for the key the figure canvas turns off (⌘Delete would also wipe the page). */
const BLOCKED_ROW = 'Reset the canvas'

/** Whether a help row is ⌘Delete / Ctrl+Delete, by its keys, so it is found in any language. */
export function isResetCanvasRow(label: string, keys: readonly string[]): boolean {
  const names = keys.map((key) => key.trim().toLowerCase())
  return (
    label.trim() === BLOCKED_ROW ||
    (names.length === 2 && ['cmd', 'ctrl', '⌘'].includes(names[0]) && names[1] === 'delete')
  )
}

function hideBlockedExcalidrawRows(): void {
  for (const row of document.querySelectorAll<HTMLElement>(
    '.excalidraw-modal-container .HelpDialog__shortcut'
  )) {
    const keys = [...row.querySelectorAll('kbd')].map((key) => key.textContent ?? '')
    if (isResetCanvasRow(row.firstElementChild?.textContent ?? '', keys)) {
      row.hidden = true
    }
  }
}

/**
 * Adds an "Aster" section to Excalidraw's `?` help: the page's shortcuts and the canvas keys
 * Aster adds, in the dialog's own markup so it reads as one list.
 */
export function ResearchFigureHelpSection(): React.JSX.Element | null {
  const api = useFigureEditorHandle((state) => state.handle?.api ?? null)
  const canvas = useFigureCanvasHelp((state) => state.entries)
  const subscribe = useCallback(
    (onChange: () => void) => (api ? api.onChange(onChange) : NO_SUBSCRIPTION()),
    [api]
  )
  const helpOpen = useSyncExternalStore(
    subscribe,
    () => api?.getAppState().openDialog?.name === 'help'
  )
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!helpOpen) {
      return
    }
    let frame = 0
    let made: HTMLElement | null = null
    const attach = (): void => {
      const header = document.querySelector('.excalidraw-modal-container .HelpDialog__header')
      if (!header) {
        frame = window.requestAnimationFrame(attach)
        return
      }
      made = document.createElement('div')
      made.dataset.asterHelp = ''
      header.after(made)
      setHost(made)
      hideBlockedExcalidrawRows()
    }
    frame = window.requestAnimationFrame(attach)
    return () => {
      window.cancelAnimationFrame(frame)
      made?.remove()
      setHost(null)
    }
  }, [helpOpen])
  if (!host || !helpOpen) {
    return null
  }
  return createPortal(
    <>
      <h3>Aster</h3>
      <div className="HelpDialog__islands-container">
        <Island
          title={translate('research.figures.help.pageTitle', 'Figures page')}
          entries={FIGURE_PAGE_SHORTCUTS}
        />
        <Island title={translate('research.figures.help.canvasTitle', 'Canvas')} entries={canvas} />
      </div>
    </>,
    host
  )
}
