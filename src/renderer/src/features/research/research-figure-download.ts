// Download a figure to this computer: the preview PNG, the print PNG, the PDF and SVG, or the
// .excalidraw source, saved where the person picks (the last folder used, first ~/Downloads).
// A paired server's file is read by main in parallel blocks, from this Mac's cache when unchanged.
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { getRevealInFileManagerLabel, revealInFileManager } from '@/lib/reveal-in-file-manager'
import { saveBlobToComputer } from '@/lib/image-save-copy'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import {
  figureFilePaths,
  figurePreviewPaths
} from '../../../../research-harness/research-figures-model.mjs'
import { plotFilePaths } from '../../../../research-harness/research-figures-plot-files.mjs'
import { readFigurePreviewSidecar } from './research-figure-preview'
import {
  projectAbsolutePath,
  projectFileSignature,
  projectRecordRoot,
  readProjectText,
  type ProjectFileOwner
} from './research-project-files'
import { pairedServerAddress, readProjectBytes } from './research-project-images'

export type FigureDownloadFormat = 'png' | 'print' | 'pdf' | 'svg' | 'source'

export type FigureDownloadItem = {
  format: FigureDownloadFormat
  path: string
  fileName: string
  /** The file is there to download. */
  available: boolean
  /** The PDF beside the scene is the server's one-picture draft, not vector. */
  rasterDraft?: boolean
}

type SaveResult = { canceled: true } | { canceled: false; destinationPath: string }

/** The file names a download offers: the figure's slug, so the copy says what it is. */
export function figureDownloadFileName(slug: string, format: FigureDownloadFormat): string {
  switch (format) {
    case 'png':
      return `${slug}.png`
    case 'print':
      return `${slug}-150dpi.png`
    case 'pdf':
      return `${slug}.pdf`
    case 'svg':
      return `${slug}.svg`
    case 'source':
      return `${slug}.excalidraw`
  }
}

async function exists(owner: ProjectFileOwner, path: string): Promise<boolean> {
  return projectFileSignature(owner, path).then(
    () => true,
    () => false
  )
}

/** What a drawn figure offers to download, each with whether its file is there now. */
export async function figureDownloadItems(
  owner: ProjectFileOwner,
  figure: { folder: string; slug: string }
): Promise<FigureDownloadItem[]> {
  const preview = figurePreviewPaths(await projectRecordRoot(owner), figure.slug)
  const files = figureFilePaths(figure.folder, figure.slug)
  const candidates: [FigureDownloadFormat, string][] = [
    ['png', preview.png],
    ['print', preview.print],
    ['pdf', files.pdf],
    ['svg', files.svg],
    ['source', files.scene]
  ]
  const [present, sidecar] = await Promise.all([
    Promise.all(candidates.map(([, path]) => exists(owner, path))),
    readFigurePreviewSidecar(owner, figure.slug, readProjectText)
  ])
  return candidates.map(([format, path], index) => ({
    format,
    path,
    fileName: figureDownloadFileName(figure.slug, format),
    available: present[index],
    ...(format === 'pdf' && sidecar?.pdf === 'raster-draft' ? { rasterDraft: true } : {})
  }))
}

/** What a plot offers: its 216 dpi PNG, PDF and SVG, as the last run left them. */
export async function plotDownloadItems(
  owner: ProjectFileOwner,
  plot: { folder: string; slug: string }
): Promise<FigureDownloadItem[]> {
  const files = plotFilePaths(plot.folder, plot.slug)
  const candidates: [FigureDownloadFormat, string][] = [
    ['png', files.png],
    ['pdf', files.pdf],
    ['svg', files.svg]
  ]
  const present = await Promise.all(candidates.map(([, path]) => exists(owner, path)))
  return candidates.map(([format, path], index) => ({
    format,
    path,
    fileName: figureDownloadFileName(plot.slug, format),
    available: present[index]
  }))
}

/**
 * Saves one project file to this computer. A paired server's file goes through main's fast read
 * (and its cache); this Mac's is copied by main; an SSH host's is read here and handed over.
 */
export async function downloadProjectFile(
  owner: ProjectFileOwner,
  relativePath: string,
  fileName: string
): Promise<SaveResult> {
  const save = window.api.mediaPreview?.saveCopy
  const address = pairedServerAddress(owner, relativePath)
  if (save && address) {
    return save({
      source: {
        kind: 'remote',
        environmentId: address.target.environmentId,
        worktree: address.worktree,
        relativePath: address.relativePath,
        ...(address.expectedEnvironmentPairingRevision === undefined
          ? {}
          : { expectedEnvironmentPairingRevision: address.expectedEnvironmentPairingRevision })
      },
      suggestedName: fileName
    })
  }
  if (save && owner.hostId === LOCAL_EXECUTION_HOST_ID) {
    return save({
      source: {
        kind: 'local',
        filePath: projectAbsolutePath(owner, relativePath),
        access: { kind: 'research-workspace', workspacePath: owner.workspacePath }
      },
      suggestedName: fileName
    })
  }
  const bytes = await readProjectBytes(owner, relativePath, 256 * 1024 * 1024)
  return saveBlobToComputer(new Blob([bytes.slice()]), fileName)
}

/** Runs a download with its toasts: where it went (with Reveal), or why it did not. */
export async function runDownloadWithToast(work: () => Promise<SaveResult>): Promise<void> {
  try {
    const result = await work()
    if (result.canceled) {
      return
    }
    const destination = result.destinationPath
    toast.success(
      translate('research.figures.download.saved', 'Saved to {{path}}', { path: destination }),
      {
        action: {
          label: getRevealInFileManagerLabel(),
          onClick: () => void revealInFileManager(destination, LOCAL_EXECUTION_HOST_ID)
        }
      }
    )
  } catch (cause) {
    toast.error(translate('research.figures.download.failed', "Couldn't download"), {
      description: cause instanceof Error ? cause.message : String(cause)
    })
  }
}
