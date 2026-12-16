import type { ListedPlot } from '../../../../research-harness/research-figures-locations.mjs'
import { largeFileBytes, limitThumbnailRead } from './research-figure-thumbnail-reads'
import {
  readPlotState,
  useCachedPlotState,
  type PlotState,
  type PlotStateReader,
  type PlotStateSlot
} from './research-plot-files'
import type { ProjectFileOwner } from './research-project-files'

// Why its own cache: the opened plot shows its full preview, which the list's state may lack.
const listStates = new Map<string, PlotStateSlot<PlotState>>()

/**
 * What the Figures list shows of a plot: its script's hash and run (the badges), and its preview
 * only when it is 1 MB or less. Queued with the list's other thumbnail reads.
 */
export const readPlotListState: PlotStateReader<PlotState> = (owner, plot, pngSignature) =>
  limitThumbnailRead(() =>
    readPlotState(
      owner,
      { ...plot, png: plot.png && largeFileBytes(pngSignature) === null },
      pngSignature
    )
  )

/** A plot's list state, read once `wanted` (its entry nears the viewport). */
export function usePlotListState(
  owner: ProjectFileOwner,
  plot: ListedPlot | null,
  signatures: Record<string, string>,
  wanted: boolean
): PlotState | null {
  return useCachedPlotState(listStates, readPlotListState, owner, plot, signatures, wanted)
}
