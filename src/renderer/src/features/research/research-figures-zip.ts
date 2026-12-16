// "All figures (.zip)": every figure's picture, PDF, SVG and Excalidraw source, every plot's files,
// and the read-only files beside them, in one archive saved where the person picks.
import { Zip, ZipDeflate, ZipPassThrough } from 'fflate'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { saveBlobToComputer } from '@/lib/image-save-copy'
import type { FigureListing } from '../../../../research-harness/research-figures-locations.mjs'
import {
  figureDownloadItems,
  plotDownloadItems,
  runDownloadWithToast,
  type FigureDownloadItem
} from './research-figure-download'
import type { ProjectFileOwner } from './research-project-files'
import { readProjectBytes } from './research-project-images'

/** Past this the archive would not fit one save through the window; Download one by one instead. */
export const FIGURE_ZIP_MAX_BYTES = 200 * 1024 * 1024
/** A paired server hands over at most this much of one file in one read. */
const FILE_MAX_BYTES = 64 * 1024 * 1024
/** How many files are read ahead while the archive is written. */
const READ_AHEAD = 4

export type FigureZipFile = {
  /** The file's name inside the archive. */
  name: string
  /** The project-relative path it is read from. */
  path: string
}

export type FigureZipPlan = {
  files: FigureZipFile[]
  /** PDFs left out because the server only holds its picture draft, not the vector figure. */
  skippedDrafts: number
}

/** Pictures and PDFs are compressed already; the rest (SVG, scenes) shrinks well. */
export function zipStoresRaw(name: string): boolean {
  return /\.(png|jpe?g|gif|webp|pdf)$/i.test(name)
}

/**
 * The files a figure archive holds: what exists of each figure and plot, then the read-only files,
 * flat, under the names a download gives them. A name two files share keeps its folder.
 */
export function planFigureZip(input: {
  figures: readonly { slug: string; items: readonly FigureDownloadItem[] }[]
  plots: readonly { slug: string; items: readonly FigureDownloadItem[] }[]
  others: readonly { folder: string; name: string }[]
}): FigureZipPlan {
  const files: FigureZipFile[] = []
  const used = new Set<string>()
  let skippedDrafts = 0
  const add = (name: string, path: string, folder?: string): void => {
    let unique = name
    if (used.has(unique)) {
      unique = `${(folder ?? 'other').replaceAll('/', '-')}-${name}`
    }
    if (used.has(unique)) {
      return
    }
    used.add(unique)
    files.push({ name: unique, path })
  }
  for (const group of [...input.figures, ...input.plots]) {
    for (const item of group.items) {
      if (!item.available) {
        continue
      }
      if (item.rasterDraft) {
        skippedDrafts += 1
        continue
      }
      add(item.fileName, item.path)
    }
  }
  for (const other of input.others) {
    add(other.name, `${other.folder}/${other.name}`, other.folder)
  }
  return { files, skippedDrafts }
}

/** Writes the files into one archive, reading a few ahead; stops between files when aborted. */
export async function buildFigureZip(
  owner: ProjectFileOwner,
  files: readonly FigureZipFile[],
  options: { signal: AbortSignal; onProgress: (done: number, total: number) => void }
): Promise<Blob> {
  const chunks: Uint8Array[] = []
  let failure: Error | null = null
  const zip = new Zip((error, chunk) => {
    if (error) {
      failure = error
    } else {
      chunks.push(chunk)
    }
  })
  const reads = new Map<number, Promise<Uint8Array>>()
  const start = (index: number): void => {
    if (index < files.length && !reads.has(index)) {
      const read = readProjectBytes(owner, files[index].path, FILE_MAX_BYTES)
      read.catch(() => undefined)
      reads.set(index, read)
    }
  }
  for (let index = 0; index < Math.min(READ_AHEAD, files.length); index += 1) {
    start(index)
  }
  let total = 0
  for (let index = 0; index < files.length; index += 1) {
    options.signal.throwIfAborted()
    const bytes = await reads.get(index)
    reads.delete(index)
    start(index + READ_AHEAD)
    options.signal.throwIfAborted()
    if (!bytes) {
      continue
    }
    total += bytes.byteLength
    if (total > FIGURE_ZIP_MAX_BYTES) {
      throw new Error(
        translate(
          'research.figures.zip.tooLarge',
          'The figures are larger than 200 MB. Download them one at a time.'
        )
      )
    }
    const entry = zipStoresRaw(files[index].name)
      ? new ZipPassThrough(files[index].name)
      : new ZipDeflate(files[index].name, { level: 6 })
    zip.add(entry)
    entry.push(bytes, true)
    options.onProgress(index + 1, files.length)
    if (failure) {
      throw failure
    }
  }
  zip.end()
  if (failure) {
    throw failure
  }
  return new Blob(
    chunks.map((chunk) => chunk.slice()),
    { type: 'application/zip' }
  )
}

/**
 * Exports every figure of the project: reads what exists, shows progress with Cancel, then the
 * save dialog (it opens in the last folder used) and the usual "Saved to … Reveal" toast.
 */
export async function exportAllFigures(
  owner: ProjectFileOwner,
  listing: FigureListing,
  fileName = 'figures.zip'
): Promise<void> {
  const toastId = toast.loading(translate('research.figures.zip.reading', 'Gathering figures…'), {
    duration: Infinity
  })
  const controller = new AbortController()
  const cancel = {
    label: translate('research.figures.zip.cancel', 'Cancel'),
    onClick: () => controller.abort()
  }
  try {
    const [figures, plots] = await Promise.all([
      Promise.all(
        listing.figures.map(async (figure) => ({
          slug: figure.slug,
          items: await figureDownloadItems(owner, figure).catch(() => [])
        }))
      ),
      Promise.all(
        listing.plots.map(async (plot) => ({
          slug: plot.slug,
          items: await plotDownloadItems(owner, plot).catch(() => [])
        }))
      )
    ])
    const plan = planFigureZip({ figures, plots, others: listing.others })
    if (!plan.files.length) {
      toast.message(translate('research.figures.zip.nothing', 'No figure files to export yet.'), {
        id: toastId,
        duration: 4000
      })
      return
    }
    toast.loading(
      translate('research.figures.zip.progress', 'Adding files… {{done}} of {{total}}', {
        done: 0,
        total: plan.files.length
      }),
      { id: toastId, duration: Infinity, action: cancel }
    )
    const blob = await buildFigureZip(owner, plan.files, {
      signal: controller.signal,
      onProgress: (done, total) =>
        toast.loading(
          translate('research.figures.zip.progress', 'Adding files… {{done}} of {{total}}', {
            done,
            total
          }),
          { id: toastId, duration: Infinity, action: cancel }
        )
    })
    toast.dismiss(toastId)
    await runDownloadWithToast(() => saveBlobToComputer(blob, fileName))
    if (plan.skippedDrafts > 0) {
      toast.message(
        translate(
          'research.figures.zip.skippedDrafts',
          'Left out {{count}} PDFs that are only server drafts. Open each figure to render its vector PDF.',
          {
            count: plan.skippedDrafts,
            defaultValue_one:
              'Left out {{count}} PDF that is only a server draft. Open the figure to render its vector PDF.'
          }
        )
      )
    }
  } catch (cause) {
    if (controller.signal.aborted) {
      toast.dismiss(toastId)
      return
    }
    toast.error(translate('research.figures.zip.failed', "Couldn't export the figures"), {
      id: toastId,
      duration: 8000,
      description: cause instanceof Error ? cause.message : String(cause)
    })
  }
}
