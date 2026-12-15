/** The failure kinds the preview sidecar carries; the desktop renderer writes the same ones. */
export type FigureHostFailureKind = 'blank' | 'invalid' | 'too-large' | 'timeout' | 'error'

/** A render that stopped for a reason the agent can be told in plain words. */
export class FigureHostError extends Error {
  readonly kind: FigureHostFailureKind
  readonly retryable: boolean

  constructor(kind: FigureHostFailureKind, message: string, retryable: boolean) {
    super(message)
    this.name = 'FigureHostError'
    this.kind = kind
    this.retryable = retryable
  }
}

/** The plain reason, kind and retry advice for whatever a render ended with. */
export function describeFigureHostError(error: unknown): {
  message: string
  kind: FigureHostFailureKind
  retryable: boolean
} {
  if (error instanceof FigureHostError) {
    return { message: error.message, kind: error.kind, retryable: error.retryable }
  }
  const raw = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim()
  const message = raw.length > 300 ? `${raw.slice(0, 297)}...` : raw
  return { message: message || 'an unknown error', kind: 'error', retryable: true }
}
