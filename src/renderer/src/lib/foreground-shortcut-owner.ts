/**
 * Pages drawn in front of the Workbench that answer some of its tab chords themselves. The
 * Workbench stays mounted behind them (so its terminals keep running), and without this its
 * ⌘T, ⌘W and ⌃Tab handlers would act on tabs the person cannot see.
 */
type ForegroundShortcutOwner = (event: KeyboardEvent) => boolean

const owners = new Set<ForegroundShortcutOwner>()

/** Claims the chords `owns` accepts while the page is on screen; returns the release. */
export function claimForegroundShortcuts(owns: ForegroundShortcutOwner): () => void {
  owners.add(owns)
  return () => {
    owners.delete(owns)
  }
}

/** True when a page in front answers this key, so the Workbench behind it leaves it alone. */
export function foregroundOwnsShortcut(event: KeyboardEvent): boolean {
  for (const owns of owners) {
    if (owns(event)) {
      return true
    }
  }
  return false
}
