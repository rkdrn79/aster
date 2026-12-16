// The Compare page's table leaves the app as Markdown or CSV, copied or saved to this Mac. Its
// entries live in the Experiment workspace's header menu (a hub panel's ⋯, a full page's ⋯).
import { Copy, Download } from 'lucide-react'
import { create } from 'zustand'
import { translate } from '@/i18n/i18n'
import { isWebClientLocation } from '@/lib/web-client-location'
import type { ComparedRun } from './research-context-packet'
import { comparisonCsv, comparisonMarkdown } from './research-comparison-export'
import type { ComparisonSummaryMode } from './research-comparison-rows'
import type { ResearchPanelMenuItem } from './research-panel-host'
import { copyTextWithToast, safeDownloadName, saveTextWithToast } from './research-save-to-computer'

/** Last or best observed: the Compare page shows it and the export follows it. */
export const useCompareSummaryMode = create<{
  summaryMode: ComparisonSummaryMode
  setSummaryMode: (mode: ComparisonSummaryMode) => void
}>((set) => ({ summaryMode: 'last', setSummaryMode: (summaryMode) => set({ summaryMode }) }))

/** Excel reads a UTF-8 CSV as ANSI without this mark, which garbles Korean names. */
const UTF8_BOM = '﻿'

/** The menu rows that take the compared table out, or none when there is nothing compared. */
export function compareExportMenuItems({
  entries,
  baselineId,
  summaryMode,
  experimentName
}: {
  entries: readonly ComparedRun[]
  baselineId: string | null
  summaryMode: ComparisonSummaryMode
  experimentName: string
}): ResearchPanelMenuItem[] {
  if (!entries.length) {
    return []
  }
  const input = { entries, baselineId, summaryMode }
  const stem = `${safeDownloadName(experimentName, 'experiment')}-compare`
  const what = translate('research.compare.whatTable', 'table')
  const items: ResearchPanelMenuItem[] = [
    {
      id: 'compare-copy-markdown',
      label: translate('research.compare.copyTableMarkdown', 'Copy table as Markdown'),
      icon: Copy,
      onSelect: () => void copyTextWithToast(comparisonMarkdown(input), what)
    },
    {
      id: 'compare-copy-csv',
      label: translate('research.compare.copyTableCsv', 'Copy table as CSV'),
      icon: Copy,
      onSelect: () => void copyTextWithToast(comparisonCsv(input), what)
    }
  ]
  if (!isWebClientLocation()) {
    items.push(
      {
        id: 'compare-save-csv',
        label: translate('research.compare.saveTableCsv', 'Save table as CSV…'),
        icon: Download,
        onSelect: () =>
          void saveTextWithToast(
            `${UTF8_BOM}${comparisonCsv(input)}`,
            `${stem}.csv`,
            'text/csv;charset=utf-8'
          )
      },
      {
        id: 'compare-save-markdown',
        label: translate('research.compare.saveTableMarkdown', 'Save table as Markdown…'),
        icon: Download,
        onSelect: () =>
          void saveTextWithToast(
            comparisonMarkdown(input),
            `${stem}.md`,
            'text/markdown;charset=utf-8'
          )
      }
    )
  }
  return items
}
