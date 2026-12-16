// Arrow-key nudges are folded into one undo step per gesture: the repeats of a held key, and taps
// that follow each other quickly (as text editors fold a burst of typing), so one ⌘Z undoes them.

/** A tap this soon after the last press or release joins the same undo step. */
export const NUDGE_JOIN_MS = 500
/**
 * While a key is down, the step stays open this long without a repeat (longer than the slowest
 * "delay until repeat"); it only closes on its own when the key's release was never seen.
 */
export const NUDGE_HELD_MS = 2500

type Identified = { readonly id: string }

export type NudgeRun<T extends Identified> = {
  /** The selection the run moves, as `nudgeSelectionKey` writes it. */
  selection: string
  /** When the last press or release happened. */
  last: number
  held: boolean
  /** Each element the run changed, as it was before the run's first press that touched it. */
  before: ReadonlyMap<string, T>
}

export function nudgeSelectionKey(ids: Iterable<string>): string {
  return [...ids].sort().join('\n')
}

/** Whether a press continues the open run: the same selection, still held or soon after. */
export function nudgeJoinsRun<T extends Identified>(
  run: NudgeRun<T> | null,
  press: { selection: string; at: number; repeat: boolean }
): run is NudgeRun<T> {
  if (!run || run.selection !== press.selection) {
    return false
  }
  return press.repeat || run.held || press.at - run.last <= NUDGE_JOIN_MS
}

/**
 * The run after one more press. `current` is the scene before the press and `next` after it;
 * an element the press replaced keeps the oldest copy the run has seen of it.
 */
export function addNudge<T extends Identified>(
  run: NudgeRun<T> | null,
  press: { selection: string; at: number },
  current: readonly T[],
  next: readonly T[]
): NudgeRun<T> {
  const before = new Map(run?.before)
  const was = new Map(current.map((element) => [element.id, element]))
  for (const element of next) {
    const previous = was.get(element.id)
    if (previous && previous !== element && !before.has(element.id)) {
      before.set(element.id, previous)
    }
  }
  return { selection: press.selection, last: press.at, held: true, before }
}

/** The key was let go: the run stays open for a quick next tap. */
export function releaseNudge<T extends Identified>(run: NudgeRun<T>, at: number): NudgeRun<T> {
  return { ...run, held: false, last: at }
}

/** How long the run may stay open from now before it is recorded. */
export function nudgeRunIdleMs(run: NudgeRun<Identified>): number {
  return run.held ? NUDGE_HELD_MS : NUDGE_JOIN_MS
}

const MODIFIERS = new Set(['Shift', 'Alt', 'Meta', 'Control', 'CapsLock', 'Fn'])

/**
 * A modifier pressed on its own (Shift before a coarse nudge, ⌘ before ⌘Z) leaves the run open;
 * any other key that is not a nudge closes it before it acts.
 */
export function isNudgeModifierKey(key: string): boolean {
  return MODIFIERS.has(key)
}

/**
 * The two scenes that record the run as one undo step: `back` has what the run moved as it was
 * before (applied without recording), `forward` is the scene now (recorded). Elements the run did
 * not touch stay the same objects, so nothing else reads as changed. Null when nothing moved.
 */
export function nudgeRunFold<T extends Identified>(
  run: NudgeRun<T>,
  current: readonly T[],
  bump: (element: T) => T
): { back: T[]; forward: T[] } | null {
  const touched = current.filter((element) => {
    const was = run.before.get(element.id)
    return was !== undefined && was !== element
  })
  if (!touched.length) {
    return null
  }
  const ids = new Set(touched.map((element) => element.id))
  const back = current.map((element) => {
    const was = ids.has(element.id) ? run.before.get(element.id) : undefined
    return was ? bump(was) : element
  })
  const forward = current.map((element) => (ids.has(element.id) ? bump(element) : element))
  return { back, forward }
}
