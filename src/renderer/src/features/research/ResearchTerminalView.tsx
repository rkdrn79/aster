import {
  ClipboardPaste,
  Copy,
  Eraser,
  FileDown,
  RotateCcw,
  Search,
  SquareDashed,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { formatShortcutLabel } from '@/hooks/useShortcutLabel'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import TerminalSearch from '@/components/TerminalSearch'
import { AgentTerminalPreview } from '@/components/dashboard-popout/AgentTerminalPreview'
import type { ResearchTerminalTools } from './use-research-terminal-tools'

// A hub terminal opens with this many rows of history above the screen.
const PANEL_SCROLLBACK_ROWS = 1_000

/**
 * The live terminal of the panel, with its right-click menu and find bar. Why scrollback: the
 * dialog peek shows the last screen; a panel is where a person scrolls back through a training log.
 */
export function ResearchTerminalView({
  ptyId,
  tools
}: {
  ptyId: string
  tools: ResearchTerminalTools
}): React.JSX.Element {
  const keybindings = useAppStore((state) => state.keybindings)
  const found = formatShortcutLabel('terminal.search', keybindings)
  const cleared = formatShortcutLabel('terminal.clear', keybindings)
  const selectedAll = formatShortcutLabel('terminal.selectAll', keybindings)
  const live = tools.terminal !== null
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <AgentTerminalPreview
            key={ptyId}
            ptyId={ptyId}
            className="min-h-0 flex-1"
            scrollbackRows={PANEL_SCROLLBACK_ROWS}
            onTerminal={tools.attach}
            onCommand={tools.runCommand}
          />
          <TerminalSearch
            isOpen={tools.findOpen}
            onClose={tools.closeFind}
            searchAddon={tools.searchAddon}
            searchStateRef={tools.searchStateRef}
          />
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent
        className="min-w-52"
        onCloseAutoFocus={(event) => {
          // Why: the menu returns focus to its trigger; the terminal only types with its own focus.
          event.preventDefault()
          tools.terminal?.focus()
        }}
      >
        <ContextMenuItem disabled={!live || !tools.hasSelection} onSelect={tools.copy}>
          <Copy aria-hidden />
          {translate('research.panels.terminal.copy', 'Copy')}
        </ContextMenuItem>
        <ContextMenuItem disabled={!live} onSelect={tools.paste}>
          <ClipboardPaste aria-hidden />
          {translate('research.panels.terminal.paste', 'Paste')}
        </ContextMenuItem>
        <ContextMenuItem disabled={!live} onSelect={tools.selectAll}>
          <SquareDashed aria-hidden />
          {translate('research.panels.terminal.selectAll', 'Select all')}
          {selectedAll ? <ContextMenuShortcut>{selectedAll}</ContextMenuShortcut> : null}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={!live} onSelect={tools.openFind}>
          <Search aria-hidden />
          {translate('research.panels.terminal.find', 'Find in terminal')}
          {found ? <ContextMenuShortcut>{found}</ContextMenuShortcut> : null}
        </ContextMenuItem>
        <ContextMenuItem disabled={!live} onSelect={tools.clear}>
          <Eraser aria-hidden />
          {translate('research.panels.terminal.clear', 'Clear terminal')}
          {cleared ? <ContextMenuShortcut>{cleared}</ContextMenuShortcut> : null}
        </ContextMenuItem>
        <ContextMenuItem disabled={!live} onSelect={tools.saveOutput}>
          <FileDown aria-hidden />
          {translate('research.panels.terminal.saveOutput', 'Save output…')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={!live} onSelect={() => tools.zoom('in')}>
          <ZoomIn aria-hidden />
          {translate('research.panels.terminal.textLarger', 'Larger text')}
        </ContextMenuItem>
        <ContextMenuItem disabled={!live} onSelect={() => tools.zoom('out')}>
          <ZoomOut aria-hidden />
          {translate('research.panels.terminal.textSmaller', 'Smaller text')}
        </ContextMenuItem>
        <ContextMenuItem disabled={!live} onSelect={() => tools.zoom('reset')}>
          <RotateCcw aria-hidden />
          {translate('research.panels.terminal.textReset', 'Reset text size')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
