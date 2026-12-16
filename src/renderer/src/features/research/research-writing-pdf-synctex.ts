import { useEffect, useMemo } from 'react'
import { toast } from 'sonner'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import { parseHostAuthorityKey } from '../../../../shared/host-authority'
import type {
  ResearchSynctexFailure,
  ResearchSynctexOwner
} from '../../../../preload/api/research-synctex-bridge'
import type { PdfNavigationRequest } from '@/components/editor/pdf-navigation'
import type { PdfPagePoint } from '@/components/editor/pdf-page-point'
import { translate } from '@/i18n/i18n'
import { useResearchHostOutage } from './use-research-host-outage'

/** A request to show where a TeX line was typeset; each new object is looked up once. */
export type WritingPdfSourceLookup = { sourcePath: string; line: number; requestId: number }

/**
 * Whose map SyncTeX reads for a Writing PDF: the Experiment on this computer, else the project's
 * workspace here or on an Aster server. Null over plain SSH, where Aster builds no PDF.
 */
export function writingSynctexOwner(
  record: Pick<ExperimentRecord, 'id' | 'hostId' | 'workspaceId' | 'workspacePath'>,
  projectOnly: boolean
): ResearchSynctexOwner | null {
  const authority = parseHostAuthorityKey(record.hostId)
  if (authority?.at !== 'local' || !window.api?.researchSynctex) {
    return null
  }
  if (authority.endpoint.kind === 'self' && !projectOnly) {
    return { experimentId: record.id }
  }
  const { hostId, workspaceId, workspacePath } = record
  return { workspace: { hostId, workspaceId, workspacePath } }
}

/** The owner, kept while the record's host and workspace stay the same. */
export function useWritingSynctexOwner(
  record: ExperimentRecord,
  projectOnly: boolean
): ResearchSynctexOwner | null {
  const { id, hostId, workspaceId, workspacePath } = record
  return useMemo(
    () => writingSynctexOwner({ id, hostId, workspaceId, workspacePath }, projectOnly),
    [id, hostId, workspaceId, workspacePath, projectOnly]
  )
}

function serverNotConnected(): string {
  return translate(
    'research.writing.pdf.serverNotConnected',
    'Server not connected. Try again when it is back.'
  )
}

function failureText(failure: ResearchSynctexFailure): string {
  return failure.reason === 'server-offline' ? serverNotConnected() : failure.message
}

/**
 * SyncTeX for the PDF pane: TeX-line requests scroll the PDF to where the line was typeset, and
 * `findSource` gives the TeX line under a spot. A project whose server is out says so quietly.
 */
export function useWritingPdfSynctex({
  record,
  projectOnly,
  pdfPath,
  mainSourcePath,
  sourceLookup,
  onNavigate
}: {
  record: ExperimentRecord
  projectOnly: boolean
  /** The shown PDF, workspace-relative; null before there is one. */
  pdfPath: string | null
  /** The main .tex the PDF is built from. */
  mainSourcePath: string
  sourceLookup: WritingPdfSourceLookup | null
  onNavigate: (request: PdfNavigationRequest) => void
}): {
  available: boolean
  findSource: (point: PdfPagePoint) => Promise<{ sourcePath: string; line: number } | null>
} {
  const owner = useWritingSynctexOwner(record, projectOnly)
  const outage = useResearchHostOutage(owner?.workspace ? record.hostId : null)

  useEffect(() => {
    if (!sourceLookup) {
      return
    }
    if (!pdfPath || !owner || !window.api.researchSynctex?.pdfAt) {
      toast.message(
        translate(
          'research.writing.pdf.compileFirst',
          'Compile the PDF first to find this line in it'
        )
      )
      return
    }
    if (outage) {
      toast.message(serverNotConnected())
      return
    }
    let live = true
    void window.api.researchSynctex
      .pdfAt({
        ...owner,
        pdfPath,
        mainSourcePath,
        sourcePath: sourceLookup.sourcePath,
        line: sourceLookup.line
      })
      .then((result) => {
        if (!live) {
          return
        }
        if (result.status === 'ok') {
          onNavigate({
            pageNumber: result.pageNumber,
            boxes: result.boxes,
            requestId: sourceLookup.requestId
          })
        } else {
          toast.message(failureText(result))
        }
      })
    return () => {
      live = false
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- each request is looked up once; a rebuilt PDF must not replay an older one.
  }, [sourceLookup])

  async function findSource(
    point: PdfPagePoint
  ): Promise<{ sourcePath: string; line: number } | null> {
    if (!pdfPath || !owner) {
      return null
    }
    if (outage) {
      toast.message(serverNotConnected())
      return null
    }
    const result = await window.api.researchSynctex.sourceAt({
      ...owner,
      pdfPath,
      mainSourcePath,
      ...point
    })
    if (result.status !== 'ok') {
      toast.message(failureText(result))
      return null
    }
    return result
  }

  return { available: owner !== null, findSource }
}
