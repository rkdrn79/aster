import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  FileText,
  LayoutGrid,
  Library,
  MessageSquareText,
  MoreHorizontal,
  Palette,
  Save,
  SquareDashedMousePointer
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { useMeasuredWidth } from '@/components/right-sidebar/right-sidebar-measured-width'
import type { FigureSwatch } from '../../../../research-harness/research-figures-style.mjs'
import { ResearchFigureDragOut } from './ResearchFigureDragOut'
import { ResearchFigureExportMenu } from './ResearchFigureExportMenu'
import { ResearchFigurePageControl } from './ResearchFigurePageControl'
import { ResearchFigureSaveButton } from './ResearchFigureSaveButton'
import { ResearchFigureStylePanel } from './ResearchFigureStylePanel'
import { ArrangeMenuItems, ColorMenuItems, PartsMenuItems } from './ResearchFigureToolbarMenus'
import { ResearchFigureUseInPaper } from './ResearchFigureUseInPaper'
import type { ArrangeShortcut } from './research-figure-arrange'
import { onFigureCommand } from './research-figure-commands'
import { useFigureToolbarCommand } from './research-figure-shortcuts'
import { figureToolbarLayout, type ToolbarSlot } from './research-figure-toolbar-layout'
import { useResearchFigures } from './research-figures-store'
import { translate } from '@/i18n/i18n'

export { sendArrangeShortcut, type ArrangeShortcut } from './research-figure-arrange'

const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.platform)
const chord = (keys: string, other: string): string => (isMac ? keys : other)
/** Every control in the row is 28 px tall; quiet ones are ghost, one action is filled. */
const TOOL = 'h-7'

function ToolbarDivider(): React.JSX.Element {
  return <span className="mx-1 h-4 w-px shrink-0 rounded-full bg-border" aria-hidden />
}

type Props = {
  dirty: boolean
  busy: 'saving' | 'exporting' | null
  /** When the last save finished, for "Saved · 2s ago". */
  savedAt: number | null
  areaMode: boolean
  selectionCount: number
  /** The selection as a person counts it: a group or a box with its label is one item. */
  selectionItems: number
  fontPt: number | null
  onSave: () => void
  onGenerateInArea: () => void
  onAskSelection: () => void
  onArrange: (shortcut: ArrangeShortcut) => void
  /** The figure's style and accent (from its page), for the Colors menu. */
  paperStyle: { style: string | null; accent: string | null }
  onPalette: (entry: FigureSwatch) => void
  onParts: () => void
  /** Saves the selection as a reusable part (project or all projects). */
  onSavePart: () => void
}

function saveLabel(busy: Props['busy'], dirty: boolean): string {
  return busy === 'saving'
    ? translate('research.figures.save.saving', 'Saving…')
    : busy === 'exporting'
      ? translate('research.figures.save.exporting', 'Exporting…')
      : dirty
        ? translate('research.figures.save.save', 'Save')
        : translate('research.figures.ui.FigureSaveButton.cbdae975', 'Saved')
}

/**
 * The figure's tools. Controls fold into "⋯ More" by priority as the canvas narrows (Parts
 * first, Export never), and the page's shortcuts open Export, Use in paper, Ask and Generate.
 */
export function ResearchFigureToolbar(props: Props): React.JSX.Element {
  const { dirty, busy, areaMode, selectionCount, selectionItems, fontPt } = props
  const [width, setWidth] = useState(0)
  const measure = useMeasuredWidth(useCallback((value: number | null) => setWidth(value ?? 0), []))
  const layout = figureToolbarLayout(width, fontPt !== null ? 44 : 0)
  const show = (slot: ToolbarSlot): boolean => layout.visible.has(slot)
  const [menu, setMenu] = useState<'export' | 'page' | 'colors' | 'style' | null>(null)
  const [paperOpen, setPaperOpen] = useState(false)
  const manuscript = useResearchFigures((state) => state.manuscript)
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  useEffect(
    () =>
      useFigureToolbarCommand.subscribe((state, previous) => {
        if (state.seq === previous.seq || !state.command) {
          return
        }
        const current = latest.current
        if (state.command === 'ask' && current.selectionCount > 0) {
          current.onAskSelection()
        } else if (state.command === 'generate') {
          current.onGenerateInArea()
        } else if (state.command === 'export') {
          setMenu('export')
        } else if (state.command === 'paper') {
          setPaperOpen(true)
        }
      }),
    []
  )
  useEffect(
    () =>
      // The canvas's figure menu: its page size, colours and export open these controls.
      onFigureCommand((command) => {
        const open =
          command === 'page-size'
            ? 'page'
            : command === 'export'
              ? 'export'
              : command === 'style'
                ? 'style'
                : null
        if (open) {
          // Why the frame: Excalidraw's menu is still closing and would take the focus back.
          window.requestAnimationFrame(() => setMenu(open))
        }
      }),
    []
  )
  // Why the ref: a menu hands focus back to its button when it finishes closing, a beat after the
  // popover it opened appears; focus landing there counts as leaving the popover and closes it.
  const handingOff = useRef(false)
  const later = (open: () => void) => () => {
    handingOff.current = true
    window.requestAnimationFrame(open)
  }
  const keepHandoffFocus = (event: Event): void => {
    if (handingOff.current) {
      handingOff.current = false
      event.preventDefault()
    }
  }

  const save = (
    <ResearchFigureSaveButton
      dirty={dirty}
      busy={busy}
      savedAt={props.savedAt}
      onSave={props.onSave}
    />
  )
  const generate = (
    <Button
      size="xs"
      variant={areaMode ? 'secondary' : 'ghost'}
      className={TOOL}
      aria-pressed={areaMode}
      aria-label={translate('research.figures.ui.FigureToolbar.8d497947', 'Generate in area')}
      title={translate(
        'research.figures.ui.FigureToolbar.79f9223b',
        'Drag over the canvas, or select a frame, then say what goes there ({{value0}})',
        { value0: chord('⌘⇧G', 'Ctrl+Shift+G') }
      )}
      onClick={props.onGenerateInArea}
    >
      <SquareDashedMousePointer aria-hidden />{' '}
      {translate('research.figures.ui.FigureToolbar.8405f456', 'Generate')}
    </Button>
  )
  const ask = (
    <Button
      size="xs"
      variant="ghost"
      className={TOOL}
      aria-label={translate('research.figures.ui.FigureToolbar.11cddda5', 'Ask about selection')}
      title={translate(
        'research.figures.ui.FigureToolbar.85c5e50d',
        'Ask the agent about the selected elements ({{value0}})',
        { value0: chord('⌘K', 'Ctrl+K') }
      )}
      disabled={selectionCount === 0}
      onClick={props.onAskSelection}
    >
      <MessageSquareText aria-hidden />{' '}
      {translate('research.figures.ui.FigureToolbar.204f5b86', 'Ask')}
    </Button>
  )
  const iconMenu = (
    label: string,
    Icon: typeof Palette,
    items: React.ReactNode,
    control?: { open: boolean; onOpenChange: (open: boolean) => void }
  ) => (
    <DropdownMenu {...control}>
      <DropdownMenuTrigger asChild>
        <Button size="xs" variant="ghost" className={TOOL} aria-label={label} title={label}>
          <Icon aria-hidden />
          <ChevronDown aria-hidden className="opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-56" onCloseAutoFocus={keepHandoffFocus}>
        {items}
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const arrangeItems = (
    <ArrangeMenuItems selectionItems={selectionItems} onArrange={props.onArrange} />
  )
  const colorItems = (
    <ColorMenuItems
      paperStyle={props.paperStyle}
      onPalette={props.onPalette}
      onPaperColors={later(() => setMenu('style'))}
    />
  )
  // Why an anchor round the Colors menu: the paper colors open beside the control they belong to.
  const colors = (
    <Popover open={menu === 'style'} onOpenChange={(open) => setMenu(open ? 'style' : null)}>
      <PopoverAnchor asChild>
        <span className="inline-flex">
          {iconMenu('Colors', Palette, colorItems, {
            open: menu === 'colors',
            onOpenChange: (open) => setMenu(open ? 'colors' : null)
          })}
        </span>
      </PopoverAnchor>
      <PopoverContent
        align="start"
        aria-label={translate('research.figures.ui.FigureToolbar.5b9cec96', 'Paper colors')}
        role="dialog"
        className="w-[344px]"
      >
        <ResearchFigureStylePanel />
      </PopoverContent>
    </Popover>
  )
  const partsItems = (
    <PartsMenuItems
      selectionCount={selectionCount}
      onParts={props.onParts}
      onSavePart={props.onSavePart}
    />
  )

  return (
    <div
      ref={measure}
      role="toolbar"
      aria-label={translate('research.figures.ui.FigureToolbar.e8022523', 'Figure tools')}
      className="flex h-9 shrink-0 flex-nowrap items-center gap-1 overflow-hidden border-b border-border px-2"
    >
      {show('save') ? save : null}
      {show('save') && (show('generate') || show('ask')) ? <ToolbarDivider /> : null}
      {show('generate') ? generate : null}
      {show('ask') ? ask : null}
      {show('arrange') || show('colors') || show('parts') ? <ToolbarDivider /> : null}
      {show('arrange') ? iconMenu('Arrange', LayoutGrid, arrangeItems) : null}
      {show('colors') || menu === 'colors' || menu === 'style' ? colors : null}
      {show('parts') ? iconMenu('ML parts', Library, partsItems) : null}
      {fontPt !== null && !layout.overflow.length ? (
        <span
          className="ml-1 inline-flex h-5 items-center text-2xs text-muted-foreground tabular-nums"
          title={translate('research.figures.ui.FigureToolbar.f65617ce', 'Text size when printed')}
        >
          {fontPt} pt
        </span>
      ) : null}
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {show('page') || menu === 'page' ? (
          <ResearchFigurePageControl
            open={menu === 'page'}
            onOpenChange={(open) => setMenu(open ? 'page' : null)}
          />
        ) : null}
        {show('paper') ? (
          <Button
            size="xs"
            className={TOOL}
            aria-label={translate('research.figures.ui.FigureToolbar.2c6c05cd', 'Use in paper')}
            title={translate(
              'research.figures.ui.FigureToolbar.c3f07214',
              'Use in paper ({{value0}})',
              { value0: chord('⌘⇧L', 'Ctrl+Shift+L') }
            )}
            onClick={() => setPaperOpen(true)}
          >
            <FileText aria-hidden />{' '}
            {translate('research.figures.ui.FigureToolbar.2c6c05cd', 'Use in paper')}
          </Button>
        ) : null}
        <ResearchFigureDragOut selectionCount={selectionCount} />
        <ResearchFigureExportMenu
          open={menu === 'export'}
          onOpenChange={(open) => setMenu(open ? 'export' : null)}
          selectionCount={selectionCount}
          disabled={busy !== null}
        />
        {layout.overflow.length ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="icon-xs"
                variant="ghost"
                className="size-7"
                aria-label={translate(
                  'research.figures.ui.FigureToolbar.d000309d',
                  'More figure tools'
                )}
                title={translate('research.figures.ui.FigureToolbar.d1f28cae', 'More')}
              >
                <MoreHorizontal aria-hidden />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="min-w-52"
              onCloseAutoFocus={keepHandoffFocus}
            >
              {layout.overflow.map((slot) => {
                switch (slot) {
                  case 'save':
                    return (
                      <DropdownMenuItem key={slot} disabled={busy !== null} onSelect={props.onSave}>
                        <Save aria-hidden /> {saveLabel(busy, dirty)}
                      </DropdownMenuItem>
                    )
                  case 'ask':
                    return (
                      <DropdownMenuItem
                        key={slot}
                        disabled={selectionCount === 0}
                        onSelect={props.onAskSelection}
                      >
                        <MessageSquareText aria-hidden />{' '}
                        {translate(
                          'research.figures.ui.FigureToolbar.11cddda5',
                          'Ask about selection'
                        )}
                      </DropdownMenuItem>
                    )
                  case 'generate':
                    return (
                      <DropdownMenuItem key={slot} onSelect={props.onGenerateInArea}>
                        <SquareDashedMousePointer aria-hidden />{' '}
                        {translate(
                          'research.figures.ui.FigureToolbar.8d497947',
                          'Generate in area'
                        )}
                      </DropdownMenuItem>
                    )
                  case 'paper':
                    return (
                      <DropdownMenuItem key={slot} onSelect={later(() => setPaperOpen(true))}>
                        <FileText aria-hidden />{' '}
                        {translate('research.figures.ui.FigureToolbar.d24d4607', 'Use in paper…')}
                      </DropdownMenuItem>
                    )
                  case 'page':
                    return (
                      <DropdownMenuItem key={slot} onSelect={later(() => setMenu('page'))}>
                        <ChevronDown aria-hidden />{' '}
                        {translate('research.figures.ui.FigureToolbar.03191f45', 'Page size…')}
                      </DropdownMenuItem>
                    )
                  case 'export':
                    return null
                  case 'arrange':
                  case 'colors':
                  case 'parts': {
                    const [label, Icon, items] =
                      slot === 'arrange'
                        ? (['Arrange', LayoutGrid, arrangeItems] as const)
                        : slot === 'colors'
                          ? (['Colors', Palette, colorItems] as const)
                          : (['ML parts', Library, partsItems] as const)
                    return (
                      <DropdownMenuSub key={slot}>
                        <DropdownMenuSubTrigger>
                          <Icon aria-hidden /> {label}
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="min-w-56">
                          {items}
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>
                    )
                  }
                }
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <ResearchFigureUseInPaper
        open={paperOpen}
        onOpenChange={setPaperOpen}
        manuscript={manuscript}
        dirty={dirty}
      />
    </div>
  )
}
