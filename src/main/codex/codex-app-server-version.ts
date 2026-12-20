// Which Codex answered: its app-server names itself in `initialize`'s user agent, so a session can
// say "Codex 0.179.0 refused" without a second `codex --version` process.

/** What the app-server said of itself on `initialize`. */
export type CodexAppServerSessionInfo = {
  /** Codex's own version ("0.179.0"); null when its answer names none. */
  codexVersion: string | null
}

/** "0.179.0" from `orca_desktop/0.179.0 (Mac OS 15.7; arm64) unknown (…)`. */
export function codexVersionFromInitialize(result: unknown): string | null {
  const userAgent: unknown =
    result && typeof result === 'object' ? Reflect.get(result, 'userAgent') : undefined
  if (typeof userAgent !== 'string') {
    return null
  }
  const match = /^[^/\s]+\/(\d+\.\d+\.\d+[\w.+-]*)/.exec(userAgent)
  return match ? match[1]! : null
}
