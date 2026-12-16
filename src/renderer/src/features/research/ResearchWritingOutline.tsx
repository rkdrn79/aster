import { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FileCode2,
  LocateFixed,
  TextCursorInput
} from 'lucide-react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { getIntlLocale, translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { copyTextWithToast } from './research-save-to-computer'
import {
  headingAtLine,
  inputTexPath,
  sectionSource,
  type OutlineHeading,
  type OutlineInput,
  type TexOutline
} from './research-writing-outline'
import type { WritingOutlineState } from './use-writing-outline'

function formatCount(count: number): string {
  return new Intl.NumberFormat(getIntlLocale()).format(count)
}

/** `1,204 words`, with the grouping the interface language uses. */
export function writingWordsText(count: number): string {
  return translate('research.writing.outline.words', '{{n}} words', {
    count,
    n: formatCount(count),
    defaultValue_one: '{{n}} word'
  })
}

function visibleRows(
  items: TexOutline['items'],
  collapsed: ReadonlySet<number>
): { item: OutlineHeading | OutlineInput; hasChildren: boolean }[] {
  const rows: { item: OutlineHeading | OutlineInput; hasChildren: boolean }[] = []
  let hiddenBelow: number | null = null
  items.forEach((item, index) => {
    if (item.kind === 'heading') {
      if (hiddenBelow !== null && item.level > hiddenBelow) {
        return
      }
      hiddenBelow = null
      const next = items.slice(index + 1).find((candidate) => candidate.kind === 'heading')
      const hasChildren = next?.kind === 'heading' && next.level > item.level
      rows.push({ item, hasChildren })
      if (collapsed.has(item.line)) {
        hiddenBelow = item.level
      }
    } else if (hiddenBelow === null) {
      rows.push({ item, hasChildren: false })
    }
  })
  return rows
}

/**
 * The manuscript's sections under the TeX file list: jump to one, copy its LaTeX, see where the
 * cursor is and how many words each section has. Right-click a section for the same actions.
 */
export function ResearchWritingOutline({
  state,
  fileLabel,
  mainSourcePath,
  cursorLine,
  onGoToLine,
  onSelectFile,
  onShowInPdf
}: {
  state: WritingOutlineState
  fileLabel: string
  mainSourcePath: string
  cursorLine: number | undefined
  onGoToLine: (line: number) => void
  onSelectFile: (relativePath: string) => void
  onShowInPdf?: (line: number) => void
}): React.JSX.Element {
  const { outline, source, loading, error } = state
  const [collapsed, setCollapsed] = useState<ReadonlySet<number>>(new Set())
  const rows = useMemo(
    () => (outline ? visibleRows(outline.items, collapsed) : []),
    [outline, collapsed]
  )
  const current = outline && cursorLine ? headingAtLine(outline.items, cursorLine) : null

  function toggle(line: number): void {
    setCollapsed((existing) => {
      const next = new Set(existing)
      if (!next.delete(line)) {
        next.add(line)
      }
      return next
    })
  }

  return (
    <section
      className="@container flex min-h-0 min-w-0 flex-1 flex-col border-r border-t border-border bg-sidebar text-sidebar-foreground"
      aria-label={translate('research.writing.outline.label', 'Outline')}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 px-3 py-2">
        <h2 className="shrink-0 text-2xs font-medium text-muted-foreground">
          {translate('research.writing.outline.label', 'Outline')}
        </h2>
        {outline ? (
          <span
            className="truncate text-3xs text-muted-foreground tabular-nums"
            title={translate(
              'research.writing.outline.wordsHint',
              'Words in {{file}}: math, commands and comments are left out',
              { file: fileLabel }
            )}
          >
            {writingWordsText(outline.words)}
          </span>
        ) : null}
      </header>
      <nav
        className="worktree-sidebar-scrollbar min-h-0 flex-1 overflow-auto pb-1"
        aria-label={translate('research.writing.outline.nav', 'Sections')}
      >
        {loading ? (
          <div role="status" className="space-y-2 px-3 py-1" aria-busy="true">
            {[72, 56, 64].map((width) => (
              <div
                key={width}
                className="h-3 animate-pulse rounded bg-muted"
                style={{ width: `${width}%` }}
              />
            ))}
          </div>
        ) : null}
        {error && !outline ? (
          <p role="alert" className="px-3 py-1 text-2xs text-muted-foreground">
            {translate(
              'research.writing.outline.error',
              "Couldn't read this file for the outline."
            )}
          </p>
        ) : null}
        {outline && outline.items.length === 0 ? (
          <p className="px-3 py-1 text-2xs text-muted-foreground">
            {translate(
              'research.writing.outline.empty',
              'No sections yet. A \\section{…} line in this file shows up here.'
            )}
          </p>
        ) : null}
        {rows.map(({ item, hasChildren }) => {
          if (item.kind === 'input') {
            const path = inputTexPath(mainSourcePath, item.target)
            return (
              <button
                key={`input:${item.line}:${item.target}`}
                type="button"
                title={translate('research.writing.outline.openFile', 'Open {{file}}', {
                  file: path
                })}
                className="flex w-full min-w-0 items-center gap-2 px-3 py-1 text-left text-xs text-muted-foreground hover:bg-sidebar-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
                onClick={() => onSelectFile(path)}
              >
                <FileCode2 className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate font-mono text-2xs">{item.target}</span>
              </button>
            )
          }
          const isCurrent = current?.line === item.line
          const isCollapsed = collapsed.has(item.line)
          const Chevron = isCollapsed ? ChevronRight : ChevronDown
          const label =
            item.title || translate('research.writing.outline.untitled', 'Untitled section')
          return (
            <ContextMenu key={`heading:${item.line}`}>
              <ContextMenuTrigger asChild>
                <div
                  className={cn(
                    'group/outline flex min-w-0 items-center hover:bg-sidebar-accent',
                    isCurrent && 'bg-sidebar-accent font-medium'
                  )}
                  style={{ paddingInlineStart: `${4 + Math.max(0, item.level - 2) * 12}px` }}
                >
                  {hasChildren ? (
                    <button
                      type="button"
                      aria-expanded={!isCollapsed}
                      aria-label={
                        isCollapsed
                          ? translate('research.writing.outline.expand', 'Expand {{title}}', {
                              title: label
                            })
                          : translate('research.writing.outline.collapse', 'Collapse {{title}}', {
                              title: label
                            })
                      }
                      className="grid size-5 shrink-0 place-items-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                      onClick={() => toggle(item.line)}
                    >
                      <Chevron className="size-3.5" aria-hidden />
                    </button>
                  ) : (
                    <span className="size-5 shrink-0" aria-hidden />
                  )}
                  <button
                    type="button"
                    aria-current={isCurrent ? 'location' : undefined}
                    title={`${label} · ${translate(
                      'research.writing.outline.lineWords',
                      'line {{line}}, {{words}}',
                      {
                        line: item.line,
                        words: writingWordsText(item.words)
                      }
                    )}`}
                    className="flex min-w-0 flex-1 items-baseline gap-2 py-1 pr-3 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sidebar-ring"
                    onClick={() => onGoToLine(item.line)}
                  >
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                    <span className="hidden shrink-0 text-3xs text-muted-foreground tabular-nums @[11rem]:inline">
                      {formatCount(item.words)}
                    </span>
                  </button>
                </div>
              </ContextMenuTrigger>
              <ContextMenuContent className="min-w-52">
                <ContextMenuItem onSelect={() => onGoToLine(item.line)}>
                  <TextCursorInput aria-hidden />
                  {translate('research.writing.outline.goTo', 'Go to section')}
                </ContextMenuItem>
                {onShowInPdf ? (
                  <ContextMenuItem onSelect={() => onShowInPdf(item.line)}>
                    <LocateFixed aria-hidden />
                    {translate('research.writing.outline.showInPdf', 'Show in PDF')}
                  </ContextMenuItem>
                ) : null}
                <ContextMenuSeparator />
                <ContextMenuItem
                  disabled={source === null}
                  onSelect={() =>
                    source !== null &&
                    void copyTextWithToast(
                      sectionSource(source, item),
                      translate('research.writing.outline.sectionLatex', 'section (LaTeX)')
                    )
                  }
                >
                  <Copy aria-hidden />
                  {translate('research.writing.outline.copySection', 'Copy section (LaTeX)')}
                </ContextMenuItem>
                <ContextMenuItem
                  onSelect={() =>
                    void copyTextWithToast(
                      label,
                      translate('research.writing.outline.heading', 'heading')
                    )
                  }
                >
                  <Copy aria-hidden />
                  {translate('research.writing.outline.copyHeading', 'Copy heading')}
                </ContextMenuItem>
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
      </nav>
    </section>
  )
}
