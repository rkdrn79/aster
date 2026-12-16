import { Copy, FileCode2, FileSearch, FolderOpen, Hash, ListChecks, SpellCheck } from 'lucide-react'
import { translate } from '@/i18n/i18n'
import { getRevealInFileManagerLabel } from '@/lib/reveal-in-file-manager'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import type { ResearchPanelMenuItem } from './research-panel-host'
import { writingWordsText } from './ResearchWritingOutline'
import {
  copyProjectFilePath,
  projectFilesAreOnThisMac,
  revealProjectFile
} from './research-writing-file-actions'

/** The Writing page's secondary actions: the dock tab's ⋯ menu in a panel, a ⋯ of its own on the page. */
export function buildManuscriptOptions(input: {
  record: Pick<ExperimentRecord, 'hostId' | 'workspaceId' | 'workspacePath'>
  /** The main .tex file's project path, once the manuscript opens. */
  mainFile: string | null
  wordCount: { words: number; file: string } | null
  busy: 'catalog' | 'create' | 'save' | null
  onEditMainFile: () => void
  onCheck: () => void
  onClaims: () => void
  onUseCatalog: () => void
}): ResearchPanelMenuItem[] {
  const { record, mainFile, wordCount, busy } = input
  return [
    ...(wordCount
      ? [
          {
            id: 'words',
            label: `${writingWordsText(wordCount.words)} · ${wordCount.file.split('/').at(-1)}`,
            icon: Hash,
            disabled: true,
            onSelect: () => undefined
          }
        ]
      : []),
    {
      id: 'main-file',
      label: translate('research.writing.menu.mainFile', 'Main TeX file…'),
      icon: FileCode2,
      onSelect: input.onEditMainFile
    },
    ...(mainFile
      ? [
          {
            id: 'check',
            label: translate('research.writing.menu.check', 'Check writing'),
            icon: SpellCheck,
            onSelect: input.onCheck
          },
          {
            id: 'claims',
            label: translate('research.writing.menu.claims', 'Claims and numbers'),
            icon: ListChecks,
            onSelect: input.onClaims
          },
          {
            id: 'copy-path',
            label: translate('research.writing.menu.copyPath', 'Copy main file path'),
            icon: Copy,
            onSelect: () => void copyProjectFilePath(record, mainFile, 'absolute')
          },
          ...(projectFilesAreOnThisMac(record)
            ? [
                {
                  id: 'reveal',
                  label: getRevealInFileManagerLabel(),
                  icon: FolderOpen,
                  onSelect: () => void revealProjectFile(record, mainFile)
                }
              ]
            : [])
        ]
      : []),
    ...(record.hostId === 'local'
      ? [
          {
            id: 'catalog',
            label:
              busy === 'catalog'
                ? translate('research.writing.menu.reading', 'Reading…')
                : translate('research.writing.menu.useCatalog', "Use project's main file"),
            icon: FileSearch,
            disabled: busy === 'catalog',
            onSelect: input.onUseCatalog
          }
        ]
      : [])
  ]
}
