import { Suspense, lazy, useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { Button } from '@/components/ui/button'
import type { ListedFigureFile } from '../../../../research-harness/research-figures-locations.mjs'
import {
  FigurePublishConflict,
  publishFigureCopy,
  toastPublishConflict,
  toastPublished
} from './research-figure-publish'
import { readProjectFile, type ProjectFileOwner } from './research-project-files'
import { projectImageUrl } from './research-project-images'
import { FileDownloadContextMenu, ResearchFigureFileDownload } from './ResearchFigureDownloadMenu'
import { useDragOut } from './research-drag-out'

const PdfViewer = lazy(() => import('@/components/editor/PdfViewer'))

type Loaded = { key: string; base64: string | null; url: string | null; error: string | null }

/** A figure Aster did not draw (a matplotlib PDF, a PNG): shown as it is, with its LaTeX line. */
export function ResearchFigurePreview({
  owner,
  file,
  workFolder,
  manuscript,
  signature
}: {
  owner: ProjectFileOwner
  file: ListedFigureFile
  workFolder: string | null
  manuscript: string | null
  signature: string
}): React.JSX.Element {
  const { name } = file
  const path = `${file.folder}/${name}`
  const key = `${path}|${signature}`
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  useEffect(() => {
    let live = true
    const load = async (): Promise<Loaded> => {
      // Why first: a paired server's picture comes from main's cache, decoded by the browser.
      const granted = await projectImageUrl(owner, path, signature)
      if (granted) {
        return { key, base64: null, url: granted.url, error: null }
      }
      const file = await readProjectFile(owner, path)
      const svg = !file.isBinary && name.toLowerCase().endsWith('.svg')
      return {
        key,
        base64: file.isBinary && name.toLowerCase().endsWith('.pdf') ? file.content : null,
        url: svg
          ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.content)}`
          : file.isBinary && file.mimeType?.startsWith('image/')
            ? `data:${file.mimeType};base64,${file.content}`
            : null,
        error: null
      }
    }
    void load().then(
      (next) => live && setLoaded(next),
      (cause: unknown) => live && setLoaded({ key, base64: null, url: null, error: String(cause) })
    )
    return () => {
      live = false
    }
  }, [owner, path, name, key, signature])
  const current = loaded?.key === key ? loaded : null
  const dragOut = useDragOut(owner, key, () => Promise.resolve({ path, name }))
  const stem = name.replace(/\.[^.]+$/, '')
  const line = `\\includegraphics[width=\\columnwidth]{figures/${name}}`
  // Why only working PDFs: a file already beside the manuscript is what the paper reads.
  const canCopy = file.kind === 'pdf' && file.folder === workFolder && manuscript !== null
  const copyToPaper = async (replace = false): Promise<void> => {
    if (!manuscript) {
      return
    }
    try {
      const result = await publishFigureCopy({
        owner,
        slug: stem,
        from: path,
        manuscript,
        sceneSha256: null,
        replace
      })
      toastPublished(result, 'copied')
    } catch (cause) {
      if (cause instanceof FigurePublishConflict) {
        toastPublishConflict(cause, () => copyToPaper(true))
      } else {
        toast.error(
          translate('research.figures.plot.notCopied', 'Not copied. {{reason}}', {
            reason: cause instanceof Error ? cause.message : String(cause)
          })
        )
      }
    }
  }

  return (
    <section
      aria-label={translate('research.figures.preview.figureLabel', 'Figure {{name}}', { name })}
      className="flex min-h-0 min-w-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2 text-xs">
        <span className="min-w-0 truncate font-medium" title={name}>
          {name}
        </span>
        <span className="shrink-0 text-muted-foreground">
          {translate('research.figures.preview.readOnly', 'Read-only · made outside Figures')}
        </span>
        {canCopy ? (
          <Button
            size="xs"
            variant="outline"
            className="ml-auto"
            onClick={() => void copyToPaper()}
          >
            {translate('research.figures.preview.copyToPaper', 'Copy to paper')}
          </Button>
        ) : null}
        <ResearchFigureFileDownload
          owner={owner}
          path={path}
          name={name}
          imageSrc={current?.url ?? null}
          className={canCopy ? undefined : 'ml-auto'}
        />
        <Button
          size="xs"
          variant="outline"
          onClick={() =>
            void window.api.ui
              .writeClipboardText(line)
              .then(() =>
                toast.success(translate('research.figures.plot.lineCopied', 'LaTeX line copied'))
              )
          }
        >
          <Copy aria-hidden />{' '}
          {translate('research.figures.item.copyInclude', 'Copy \\includegraphics')}
        </Button>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto p-4" aria-label={stem}>
        {current?.error ? (
          <p role="alert" className="text-sm text-destructive">
            {current.error}
          </p>
        ) : current?.base64 ? (
          <div className="h-full min-h-96 overflow-hidden rounded-md border border-border">
            <Suspense
              fallback={
                <p className="p-4 text-sm text-muted-foreground">
                  {translate('research.figures.preview.loadingPdf', 'Loading PDF…')}
                </p>
              }
            >
              <PdfViewer content={current.base64} filePath={path} />
            </Suspense>
          </div>
        ) : current?.url ? (
          <FileDownloadContextMenu owner={owner} path={path} name={name} signature={signature}>
            <img
              src={current.url}
              alt={name}
              decoding="async"
              className="mx-auto max-h-full max-w-full bg-white"
              {...dragOut}
            />
          </FileDownloadContextMenu>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {current
              ? translate('research.figures.preview.none', 'No preview for this file.')
              : translate('research.figures.plot.loading', 'Loading…')}
          </p>
        )}
      </div>
    </section>
  )
}
