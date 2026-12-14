import { figureFilePaths } from '../../../../research-harness/research-figures-model.mjs'
import { sceneSha256 } from './research-figure-document'
import { writeFigureRenderFailure } from './research-figure-preview'
import type { FigureRenderFailure } from './research-figure-preview-check'
import type { FigureTarget } from './research-figures-export'
import { readProjectText } from './research-project-files'

/**
 * Writes into the figure's preview sidecar why its latest version could not be drawn, so a
 * `figures preview` waiting on it says so plainly. `sceneSha256` null: the version the file has now.
 */
export async function reportFigureRenderFailure(
  target: FigureTarget,
  failure: Omit<FigureRenderFailure, 'at' | 'sceneSha256'> & { sceneSha256: string | null }
): Promise<void> {
  const hash =
    failure.sceneSha256 ??
    (await sceneSha256(
      await readProjectText(target.owner, figureFilePaths(target.folder, target.slug).scene)
    ))
  await writeFigureRenderFailure(
    target.owner,
    target,
    { ...failure, sceneSha256: hash },
    readProjectText
  )
}
