import { useEffect, useState } from 'react'
import type { ExperimentRecord } from '../../../../shared/research/research-records'
import type { PdfTextSelection } from '@/components/editor/pdf-text-selection'
import type { PdfRevisionLocation } from './research-writing-pdf-agent-send'
import { useWritingSynctexOwner } from './research-writing-pdf-synctex'

// Why typeof: a renderer reloaded before Aster restarts can run against an older preload.
function canFindSource(selection: PdfTextSelection): boolean {
  return (
    Boolean(selection.pdfRects?.length) &&
    typeof window.api.researchSynctex?.sourceRanges === 'function'
  )
}

/** SyncTeX line ranges behind a PDF selection: 'finding' while asked, null when unknown. */
export function useWritingPdfSourceLocation(
  record: ExperimentRecord,
  projectOnly: boolean,
  file: { pdfPath: string; mainSourcePath: string },
  selection: PdfTextSelection
): PdfRevisionLocation | 'finding' | null {
  const owner = useWritingSynctexOwner(record, projectOnly)
  const { pdfPath, mainSourcePath } = file
  const [location, setLocation] = useState<PdfRevisionLocation | 'finding' | null>(() =>
    owner && canFindSource(selection) ? 'finding' : null
  )
  useEffect(() => {
    const rects = selection.pdfRects
    if (!owner || !rects || !canFindSource(selection)) {
      setLocation(null)
      return
    }
    let live = true
    setLocation('finding')
    window.api.researchSynctex
      .sourceRanges({ ...owner, pdfPath, mainSourcePath, pageNumber: selection.pageNumber, rects })
      .then(
        (result) => {
          if (live) {
            setLocation(
              result.status === 'ok' ? { ranges: result.ranges, stale: result.stale } : null
            )
          }
        },
        () => {
          if (live) {
            setLocation(null)
          }
        }
      )
    return () => {
      live = false
    }
  }, [owner, pdfPath, mainSourcePath, selection])
  return location
}
