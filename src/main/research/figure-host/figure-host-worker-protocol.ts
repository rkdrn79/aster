import type { FigureHostFailureKind } from './figure-host-errors'
import type { FigureHostRender } from './figure-host-render'

/** Where the worker finds resvg's WASM and the font files (every .woff2, .ttf, .otf in the folder). */
export type FigureHostWorkerData = { wasmPath: string; fontsDir: string }

export type FigureHostWorkerRequest = { id: number; sceneText: string }

export type FigureHostWorkerReply =
  | { id: number; ok: true; result: FigureHostRender }
  | {
      id: number
      ok: false
      error: { message: string; kind: FigureHostFailureKind; retryable: boolean }
    }

export function isFigureHostWorkerRequest(value: unknown): value is FigureHostWorkerRequest {
  if (!value || typeof value !== 'object') {
    return false
  }
  return (
    typeof Reflect.get(value, 'id') === 'number' &&
    typeof Reflect.get(value, 'sceneText') === 'string'
  )
}
