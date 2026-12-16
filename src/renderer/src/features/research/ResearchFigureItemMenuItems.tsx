import type { ComponentType, ReactNode } from 'react'
import {
  Copy,
  Download,
  FileSymlink,
  FileCode2,
  FolderInput,
  FolderOpen,
  Pencil,
  Trash2
} from 'lucide-react'
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from '@/components/ui/context-menu'
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger
} from '@/components/ui/dropdown-menu'
import { translate } from '@/i18n/i18n'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import { isWebClientLocation } from '@/lib/web-client-location'
import { getRevealInFileManagerLabel } from '@/lib/reveal-in-file-manager'
import { figureMoveBlockedLabel, figureRenameBlockedLabel } from './research-figure-rename-guard'
import type { ProjectFileOwner } from './research-project-files'
import { FigureDownloadItems } from './ResearchFigureDownloadMenu'
import type { FigureDownloadItem } from './research-figure-download'

export type FigureItemAction =
  | 'rename'
  | 'duplicate'
  | 'delete'
  | 'reveal'
  | 'copy-path'
  | 'include'
  | 'script'
  | 'adopt'

type MenuParts = {
  Item: ComponentType<{
    onSelect?: (event: Event) => void
    disabled?: boolean
    className?: string
    children: ReactNode
  }>
  Separator: ComponentType
  Shortcut: ComponentType<{ children: ReactNode }>
  Sub: ComponentType<{ children: ReactNode }>
  SubTrigger: ComponentType<{ children: ReactNode }>
  SubContent: ComponentType<{ className?: string; children: ReactNode }>
}

export const CONTEXT_MENU_PARTS: MenuParts = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Shortcut: ContextMenuShortcut,
  Sub: ContextMenuSub,
  SubTrigger: ContextMenuSubTrigger,
  SubContent: ContextMenuSubContent
}

export const DROPDOWN_MENU_PARTS: MenuParts = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Shortcut: DropdownMenuShortcut,
  Sub: DropdownMenuSub,
  SubTrigger: DropdownMenuSubTrigger,
  SubContent: DropdownMenuSubContent
}

/** A figure row's actions, the same list in its right-click menu and its ⋯ menu. */
export function FigureMenuItems({
  parts,
  owner,
  folder,
  slug,
  downloads,
  hasScript,
  renameBlocked,
  canAdopt,
  onAction
}: {
  parts: MenuParts
  owner: ProjectFileOwner
  folder: string | null
  slug: string
  downloads: FigureDownloadItem[] | null
  hasScript: boolean | null
  renameBlocked: boolean
  canAdopt: boolean
  onAction: (action: FigureItemAction) => void
}): React.JSX.Element {
  const { Item, Separator, Sub, SubTrigger, SubContent, Shortcut } = parts
  // Why local only: Finder cannot show a file that lives on a server; Download brings it here.
  const onThisMac = owner.hostId === LOCAL_EXECUTION_HOST_ID
  return (
    <>
      <Item disabled={renameBlocked} onSelect={() => onAction('rename')}>
        <Pencil aria-hidden />{' '}
        {renameBlocked
          ? figureRenameBlockedLabel()
          : translate('research.figures.item.rename', 'Rename…')}
        {renameBlocked ? null : <Shortcut>F2</Shortcut>}
      </Item>
      <Item onSelect={() => onAction('duplicate')}>
        <Copy aria-hidden /> {translate('research.figures.item.duplicate', 'Duplicate')}
      </Item>
      <Item className="text-destructive" onSelect={() => onAction('delete')}>
        <Trash2 aria-hidden /> {translate('research.figures.item.delete', 'Delete…')}
        <Shortcut>⌫</Shortcut>
      </Item>
      <Separator />
      {onThisMac ? (
        <Item onSelect={() => onAction('reveal')}>
          <FolderOpen aria-hidden /> {getRevealInFileManagerLabel()}
        </Item>
      ) : null}
      <Item onSelect={() => onAction('copy-path')}>
        <FileSymlink aria-hidden /> {translate('research.figures.item.copyPath', 'Copy file path')}
      </Item>
      {folder && !isWebClientLocation() ? (
        <Sub>
          <SubTrigger>
            <Download aria-hidden /> {translate('research.figures.download.label', 'Download')}
          </SubTrigger>
          <SubContent className="min-w-56">
            <FigureDownloadItems
              owner={owner}
              subject={{ kind: 'figure', folder, slug }}
              items={downloads}
              Item={Item}
              Separator={Separator}
              Shortcut={parts.Shortcut}
            />
          </SubContent>
        </Sub>
      ) : null}
      <Item onSelect={() => onAction('include')}>
        <Copy aria-hidden />{' '}
        {translate('research.figures.item.copyInclude', 'Copy \\includegraphics')}
      </Item>
      <Item disabled={hasScript === false} onSelect={() => onAction('script')}>
        <FileCode2 aria-hidden />
        {hasScript === false
          ? translate('research.figures.item.noScript', 'No script yet')
          : translate('research.figures.item.openScript', 'Open script')}
      </Item>
      {canAdopt ? (
        <Item disabled={renameBlocked} onSelect={() => onAction('adopt')}>
          <FolderInput aria-hidden />{' '}
          {renameBlocked
            ? figureMoveBlockedLabel()
            : translate('research.figures.item.adopt', "Move to Aster's figures folder")}
        </Item>
      ) : null}
    </>
  )
}
