import { Suspense, lazy, useState } from 'react'
import { Download, FileText, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { downloadProjectFile, runDownloadWithToast } from './research-figure-download'
import { buildRebuttalPdf, type RebuttalPdfBuild } from './research-rebuttal-pdf'
import { safeDownloadName } from './research-save-to-computer'
import type { RebuttalSnapshot } from './research-rebuttal-snapshot'

const PdfViewer = lazy(() => import('@/components/editor/PdfViewer'))

/** The CVPR/ICCV-style one-page rebuttal, built from the drafts with the Writing LaTeX build. */
export function ResearchRebuttalPdfPanel({
  snapshot,
  readOnly
}: {
  snapshot: RebuttalSnapshot
  readOnly: boolean
}): React.JSX.Element {
  const [building, setBuilding] = useState(false)
  const [build, setBuild] = useState<RebuttalPdfBuild | null>(null)
  const [error, setError] = useState<string | null>(null)
  const pageLimit = snapshot.bundle.meta.limits.pdfPages

  async function run(): Promise<void> {
    setBuilding(true)
    setError(null)
    try {
      setBuild(await buildRebuttalPdf(snapshot))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setBuilding(false)
    }
  }

  const pages = build?.status === 'ok' ? build.pages : null
  return (
    <section
      aria-label={translate('research.rebuttal.assemble.pdf', 'One-page PDF')}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={building || readOnly} onClick={() => void run()}>
          {building ? <Loader2 className="animate-spin" aria-hidden /> : <FileText aria-hidden />}
          {building
            ? translate('research.rebuttal.pdf.building', 'Building PDF…')
            : build
              ? translate('research.rebuttal.pdf.rebuild', 'Rebuild PDF')
              : translate('research.rebuttal.pdf.build', 'Build PDF')}
        </Button>
        {build?.status === 'ok' ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              void runDownloadWithToast(() =>
                downloadProjectFile(
                  snapshot.owner,
                  build.pdfPath,
                  `${safeDownloadName(snapshot.bundle.meta.name, 'rebuttal')}.pdf`
                )
              )
            }
          >
            <Download aria-hidden /> {translate('research.rebuttal.pdf.save', 'Save PDF…')}
          </Button>
        ) : null}
        {build?.status === 'ok' ? (
          <span
            className={cn(
              'text-xs tabular-nums',
              pages !== null && pages > pageLimit
                ? 'font-medium text-destructive'
                : 'text-muted-foreground'
            )}
          >
            {pages === null
              ? translate('research.rebuttal.pdf.built', 'Built')
              : translate('research.rebuttal.pdf.pages', '{{count}} pages', {
                  count: pages,
                  defaultValue_one: '{{count}} page'
                })}{' '}
            · {translate('research.rebuttal.pdf.limit', 'limit {{limit}}', { limit: pageLimit })} ·{' '}
            {build.texPath}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">
            {translate(
              'research.rebuttal.pdf.writes',
              'Writes {{directory}}/responses/rebuttal.tex from the drafts and compiles it.',
              { directory: snapshot.directory }
            )}
          </span>
        )}
      </div>
      {build?.status === 'ok' && build.missing.length ? (
        <p className="text-xs text-status-warning">
          {translate(
            'research.rebuttal.pdf.missing',
            'No draft yet for {{items}}; the PDF marks them.',
            { items: build.missing.join(', ') }
          )}
        </p>
      ) : null}
      {build?.status === 'ok' && pages !== null && pages > pageLimit ? (
        <p className="text-xs text-destructive">
          {translate(
            'research.rebuttal.pdf.tooLong',
            'The rebuttal runs to {{pages}} pages; the venue allows {{limit}}. Shorten the answers.',
            { pages, limit: pageLimit }
          )}
        </p>
      ) : null}
      {error || build?.status === 'failed' ? (
        <div role="alert" className="space-y-2">
          <p className="text-xs text-destructive">
            {error ?? (build?.status === 'failed' ? build.message : '')}
          </p>
          {build?.status === 'failed' && build.output ? (
            <pre className="scrollbar-sleek max-h-48 overflow-auto rounded-md bg-muted px-3 py-2 font-mono text-2xs leading-4 whitespace-pre-wrap">
              {build.output.split('\n').slice(-40).join('\n')}
            </pre>
          ) : null}
        </div>
      ) : null}
      {build?.status === 'ok' ? (
        <div className="h-[min(70vh,56rem)] overflow-hidden rounded-xl shadow-raised">
          <Suspense
            fallback={
              <p role="status" className="p-4 text-sm text-muted-foreground">
                {translate('research.rebuttal.pdf.loading', 'Loading PDF…')}
              </p>
            }
          >
            <PdfViewer
              source={build.source}
              filePath={build.pdfPath}
              preferenceKey={`${snapshot.owner.workspaceId}:${build.pdfPath}`}
            />
          </Suspense>
        </div>
      ) : null}
    </section>
  )
}
