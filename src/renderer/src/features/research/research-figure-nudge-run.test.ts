import { describe, expect, it } from 'vitest'
import {
  NUDGE_HELD_MS,
  NUDGE_JOIN_MS,
  addNudge,
  isNudgeModifierKey,
  nudgeJoinsRun,
  nudgeRunFold,
  nudgeRunIdleMs,
  nudgeSelectionKey,
  releaseNudge,
  type NudgeRun
} from './research-figure-nudge-run'

type El = { id: string; x: number; version: number }

const el = (id: string, x: number, version = 1): El => ({ id, x, version })

/** One nudge of `ids` by `dx`, as the canvas applies it: moved elements are new objects. */
function press(scene: readonly El[], ids: readonly string[], dx: number): El[] {
  return scene.map((element) =>
    ids.includes(element.id)
      ? { ...element, x: element.x + dx, version: element.version + 1 }
      : element
  )
}

const bump = (element: El): El => ({ ...element, version: element.version + 1 })

describe('nudge runs', () => {
  const box = nudgeSelectionKey(['box', 'label'])

  it('joins the repeats of a held key and quick taps, and starts again after a pause', () => {
    const scene = [el('box', 0)]
    let run: NudgeRun<El> | null = addNudge(
      null,
      { selection: box, at: 0 },
      scene,
      press(scene, ['box'], 1)
    )
    // Held: the first repeat comes after the system's repeat delay, longer than a tap's window.
    expect(nudgeJoinsRun(run, { selection: box, at: 1200, repeat: true })).toBe(true)
    expect(nudgeJoinsRun(run, { selection: box, at: 1200, repeat: false })).toBe(true)
    run = releaseNudge(run, 1300)
    expect(nudgeRunIdleMs(run)).toBe(NUDGE_JOIN_MS)
    expect(nudgeJoinsRun(run, { selection: box, at: 1300 + NUDGE_JOIN_MS, repeat: false })).toBe(
      true
    )
    expect(nudgeJoinsRun(run, { selection: box, at: 1301 + NUDGE_JOIN_MS, repeat: false })).toBe(
      false
    )
    // The same order of ids is the same selection; another element is a new step.
    expect(
      nudgeJoinsRun(run, {
        selection: nudgeSelectionKey(['label', 'box']),
        at: 1400,
        repeat: false
      })
    ).toBe(true)
    expect(
      nudgeJoinsRun(run, { selection: nudgeSelectionKey(['other']), at: 1400, repeat: true })
    ).toBe(false)
    expect(nudgeJoinsRun(null, { selection: box, at: 0, repeat: true })).toBe(false)
  })

  it('stays open while a key is held, and only a modifier on its own leaves it open', () => {
    const scene = [el('box', 0)]
    const run = addNudge(null, { selection: box, at: 0 }, scene, press(scene, ['box'], 1))
    expect(run.held).toBe(true)
    expect(nudgeRunIdleMs(run)).toBe(NUDGE_HELD_MS)
    expect(NUDGE_HELD_MS).toBeGreaterThan(2000)
    expect(['Shift', 'Meta', 'Alt', 'Control'].every(isNudgeModifierKey)).toBe(true)
    expect(['z', 'Delete', 'Tab', 'Escape', 'ArrowLeft'].some(isNudgeModifierKey)).toBe(false)
  })

  it('remembers each element as it was before the first press that moved it', () => {
    const start = [el('box', 0), el('arrow', 10), el('page', 0)]
    const first = press(start, ['box'], 1)
    let run = addNudge(null, { selection: box, at: 0 }, start, first)
    // The second press also re-routes the connector, which the first left alone.
    const second = press(first, ['box', 'arrow'], 1)
    run = addNudge(run, { selection: box, at: 30 }, first, second)
    const third = press(second, ['box'], 1)
    run = addNudge(run, { selection: box, at: 60 }, second, third)
    expect(run.before.get('box')).toBe(start[0])
    expect(run.before.get('arrow')).toBe(first[1])
    expect(run.before.has('page')).toBe(false)
    expect(run.last).toBe(60)
  })

  it('folds the run into one change: back to before, then forward to now', () => {
    const start = [el('box', 0), el('arrow', 10), el('page', 0)]
    const first = press(start, ['box', 'arrow'], 8)
    let run = addNudge(null, { selection: box, at: 0 }, start, first)
    const now = press(first, ['box', 'arrow'], 8)
    run = addNudge(run, { selection: box, at: 40 }, first, now)

    const fold = nudgeRunFold(run, now, bump)
    if (!fold) {
      throw new Error('The run moved two elements and must fold.')
    }
    expect(fold.back.map((element) => element.x)).toEqual([0, 10, 0])
    expect(fold.forward.map((element) => element.x)).toEqual([16, 26, 0])
    // What the run moved is bumped both ways, so each update reads as a change of its own.
    expect(fold.back[0].version).toBe(start[0].version + 1)
    expect(fold.forward[0].version).toBe(now[0].version + 1)
    // The page was never moved: it stays the very same object, never read as an edit.
    expect(fold.back[2]).toBe(now[2])
    expect(fold.forward[2]).toBe(now[2])
  })

  it('records nothing when the canvas holds none of what the run moved', () => {
    const start = [el('box', 0)]
    const moved = press(start, ['box'], 1)
    const run = addNudge(null, { selection: box, at: 0 }, start, moved)
    // An undo or restore put the original object back: nothing of the run is on the canvas.
    expect(nudgeRunFold(run, start, bump)).toBeNull()
  })
})
