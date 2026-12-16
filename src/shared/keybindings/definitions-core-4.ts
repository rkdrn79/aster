import type { KeybindingDefinition } from './types'
import { platformBindings } from './definitions-support'

export const KEYBINDING_DEFINITION_CORE_4: readonly KeybindingDefinition[] = [
  {
    id: 'chat.find',
    title: 'Find in chat',
    group: 'Chat',
    scope: 'chat',
    searchKeywords: ['shortcut', 'chat', 'find', 'search'],
    defaultBindings: platformBindings(['Mod+F'])
  },
  {
    id: 'research.toggleExperimentDetails',
    title: 'Switch notebook and details',
    group: 'Research',
    scope: 'research',
    searchKeywords: [
      'shortcut',
      'research',
      'experiment',
      'notebook',
      'details',
      'runs',
      'compare',
      'outputs',
      'toggle',
      'switch'
    ],
    // Why: Mod+Shift+D is the terminal/chat split chord, and the docked Experiment chat honors it.
    defaultBindings: platformBindings(['Mod+Shift+K'])
  },
  {
    id: 'research.history.back',
    title: 'Go back in Research',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'history', 'back', 'previous', 'page'],
    // Why: browser-style chords; Ctrl+[ is Escape in terminals, so Linux/Windows use Alt+Left.
    defaultBindings: {
      darwin: ['Mod+BracketLeft'],
      linux: ['Alt+ArrowLeft'],
      win32: ['Alt+ArrowLeft']
    }
  },
  {
    id: 'research.history.forward',
    title: 'Go forward in Research',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'history', 'forward', 'next', 'page'],
    defaultBindings: {
      darwin: ['Mod+BracketRight'],
      linux: ['Alt+ArrowRight'],
      win32: ['Alt+ArrowRight']
    }
  },
  {
    id: 'research.commandPalette',
    title: 'Go to page, project or Experiment',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'command', 'palette', 'go to', 'jump', 'search'],
    // Why: Mod+K clears a focused terminal; the Research handler leaves terminals to it.
    defaultBindings: platformBindings(['Mod+K'])
  },
  {
    id: 'research.settings',
    title: 'Open Settings from Research',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'settings', 'preferences'],
    // Why: only the Research layout claims Mod+Comma; the Code layout leaves it to terminal apps.
    defaultBindings: platformBindings(['Mod+Comma'])
  },
  {
    id: 'research.projectSwitcher',
    title: 'Switch project',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'project', 'switch', 'jump', 'recent', 'open'],
    // Why: Mod+Shift+O opens a markdown file and Mod+P is quick open; Ctrl+Cmd is free on macOS.
    defaultBindings: {
      darwin: ['Cmd+Ctrl+P'],
      linux: ['Ctrl+Shift+P'],
      win32: ['Ctrl+Shift+P']
    }
  },
  {
    id: 'research.previousProject',
    title: 'Go to previous project',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'project', 'previous', 'last', 'toggle', 'switch'],
    // Why: macOS only; Ctrl+Shift+O opens markdown and Ctrl+Alt+letter is AltGr text elsewhere.
    defaultBindings: {
      darwin: ['Cmd+Ctrl+O'],
      linux: [],
      win32: []
    }
  },
  {
    id: 'research.split.openBeside',
    title: 'Open a project to the side',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'project', 'split', 'side', 'beside', 'columns'],
    // Why: terminal splits own Mod+D; Mod+Backslash is the editor-split chord and is free here.
    defaultBindings: platformBindings(['Mod+Backslash'])
  },
  {
    id: 'research.split.focusNext',
    title: 'Focus the next project side',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'project', 'split', 'side', 'focus', 'next'],
    // Why: Mod+] moves between terminal panes but is Research history here; Shift picks sides.
    defaultBindings: platformBindings(['Mod+Shift+Backslash'])
  },
  {
    id: 'research.panels.previousTab',
    title: 'Previous panel tab',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'panel', 'dock', 'tab', 'previous', 'left'],
    // Why the history chord: it acts only while the keyboard is in the dock; elsewhere it stays Back.
    defaultBindings: platformBindings(['Mod+Alt+ArrowLeft'])
  },
  {
    id: 'research.panels.nextTab',
    title: 'Next panel tab',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'panel', 'dock', 'tab', 'next', 'right'],
    defaultBindings: platformBindings(['Mod+Alt+ArrowRight'])
  },
  {
    id: 'research.panels.toggleDock',
    title: 'Collapse or expand panels',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'panel', 'dock', 'collapse', 'expand', 'hide', 'show'],
    // Why: Mod+\ opens a project beside and Mod+Shift+\ moves between sides; off macOS Ctrl+Alt+\
    // is how AltGr types a backslash on some layouts, so it takes Alt+Shift there.
    defaultBindings: {
      darwin: ['Mod+Alt+Backslash'],
      linux: ['Alt+Shift+Backslash'],
      win32: ['Alt+Shift+Backslash']
    }
  },
  {
    id: 'research.writing.compile',
    title: 'Compile the paper',
    group: 'Research',
    scope: 'research',
    searchKeywords: ['shortcut', 'research', 'writing', 'latex', 'tex', 'pdf', 'compile', 'build'],
    // Why not Mod+Enter: Monaco inserts a line below on it. Ctrl+Alt+B is AltGr text off macOS.
    defaultBindings: {
      darwin: ['Mod+Alt+B'],
      linux: ['Alt+Shift+B'],
      win32: ['Alt+Shift+B']
    }
  },
  {
    id: 'sidebar.childWorkspaces.toggle',
    title: 'Toggle Child Workspaces',
    group: 'Global',
    scope: 'global',
    searchKeywords: [
      'shortcut',
      'sidebar',
      'child',
      'children',
      'nested',
      'lineage',
      'workspaces',
      'worktree',
      'collapse',
      'expand',
      'show',
      'hide'
    ],
    // Why: ship unbound like the sleeping toggle, so no existing chord is claimed on any platform.
    defaultBindings: platformBindings([])
  },
  {
    id: 'terminal.clearPaneTitle',
    title: 'Clear Pane Title',
    group: 'Terminal Panes',
    scope: 'terminal',
    searchKeywords: ['shortcut', 'terminal', 'pane', 'clear title', 'remove title', 'title'],
    defaultBindings: platformBindings([])
  },
  {
    id: 'terminal.closePane',
    title: 'Close active pane',
    group: 'Terminal Panes',
    scope: 'terminal',
    searchKeywords: ['shortcut', 'pane', 'close'],
    defaultBindings: platformBindings(['Mod+W'])
  },
  {
    id: 'terminal.splitRight',
    title: 'Split terminal right',
    group: 'Terminal Panes',
    scope: 'terminal',
    searchKeywords: ['shortcut', 'pane', 'split', 'right'],
    defaultBindings: {
      darwin: ['Mod+D'],
      linux: ['Mod+Shift+D'],
      win32: ['Mod+Shift+D']
    }
  },
  {
    id: 'terminal.splitDown',
    title: 'Split terminal down',
    group: 'Terminal Panes',
    scope: 'terminal',
    searchKeywords: ['shortcut', 'pane', 'split', 'down'],
    defaultBindings: {
      darwin: ['Mod+Shift+D'],
      linux: ['Alt+Shift+D'],
      win32: ['Alt+Shift+D']
    }
  },
  {
    id: 'terminal.switchInputSource',
    title: 'Switch input source / language (native)',
    group: 'Terminal Panes',
    scope: 'terminal',
    searchKeywords: [
      'shortcut',
      'input',
      'source',
      'language',
      'korean',
      'english',
      'ime',
      'switch',
      'hangul',
      'layout'
    ],
    defaultBindings: {
      darwin: [],
      linux: [],
      win32: []
    },
    // Why: macOS uses Shift+Space as an input-source shortcut; Orca otherwise rejects Shift-only bindings to avoid stealing typed text.
    allowShiftOnlyKeybindings: true
  }
]
