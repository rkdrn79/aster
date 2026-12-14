import { describe, expect, it } from 'vitest'
import {
  LEADER_CHANNEL,
  TICK_CHANNEL,
  TICK_RANKS,
  createFigureTickHub,
  tickRankFrom,
  type TickTarget
} from './research-figure-tick-hub'

type FakeWindow = TickTarget & { sent: unknown[][]; destroy: () => void }

function windowOf(id: number): FakeWindow {
  let destroyed = false
  const sent: unknown[][] = []
  return {
    id,
    sent,
    isDestroyed: () => destroyed,
    send: (channel, ...args) => {
      sent.push([channel, ...args])
    },
    destroy: () => {
      destroyed = true
    }
  }
}

const ticks = (target: FakeWindow): number =>
  target.sent.filter(([channel]) => channel === TICK_CHANNEL).length
const leadership = (target: FakeWindow): unknown[] =>
  target.sent.filter(([channel]) => channel === LEADER_CHANNEL).map(([, leads]) => leads)

describe('which window renders the figure previews', () => {
  it('ticks and tells only one window, however many offer', () => {
    const hub = createFigureTickHub()
    const main = windowOf(1)
    const project = windowOf(2)
    const side = windowOf(3)
    hub.register(main, TICK_RANKS.app)
    hub.register(project, TICK_RANKS.window)
    hub.register(side, TICK_RANKS.side)
    hub.tick()
    hub.tick()
    expect([ticks(main), ticks(project), ticks(side)]).toEqual([2, 0, 0])
    expect(hub.leader()).toBe(1)
    expect([leadership(main), leadership(project), leadership(side)]).toEqual([[true], [], []])
  })

  it('lets the main window lead over a project window, whichever opened first', () => {
    const hub = createFigureTickHub()
    const project = windowOf(2)
    const main = windowOf(1)
    hub.register(project, TICK_RANKS.window)
    expect(hub.leader()).toBe(2)
    hub.register(main, TICK_RANKS.app)
    expect(hub.leader()).toBe(1)
    // The project window that led is told to stop, so two never render at once.
    expect(leadership(project)).toEqual([true, false])
    expect(leadership(main)).toEqual([true])
    hub.tick()
    expect([ticks(main), ticks(project)]).toEqual([1, 0])
  })

  it('hands over to the next window when the leader closes, and back when the main one returns', () => {
    const hub = createFigureTickHub()
    const main = windowOf(1)
    const first = windowOf(2)
    const second = windowOf(3)
    hub.register(main, TICK_RANKS.app)
    hub.register(first, TICK_RANKS.window)
    hub.register(second, TICK_RANKS.window)
    // The main window closes with project windows open: the one that opened first takes over.
    main.destroy()
    hub.tick()
    expect(hub.leader()).toBe(2)
    expect(leadership(first)).toEqual([true])
    expect(ticks(first)).toBe(1)
    expect(ticks(second)).toBe(0)
    // That one closes too: the next.
    hub.unregister(2)
    expect(hub.leader()).toBe(3)
    expect(leadership(second)).toEqual([true])
    // The main window is reopened: it leads again and the project window stands down.
    const reopened = windowOf(4)
    hub.register(reopened, TICK_RANKS.app)
    expect(hub.leader()).toBe(4)
    expect(leadership(second)).toEqual([true, false])
  })

  it('keeps a leader that is as good as a newcomer, so the work is not moved for nothing', () => {
    const hub = createFigureTickHub()
    const first = windowOf(1)
    const second = windowOf(2)
    hub.register(first, TICK_RANKS.window)
    hub.register(second, TICK_RANKS.window)
    expect(hub.leader()).toBe(1)
    expect(leadership(second)).toEqual([])
  })

  it('tells a page that reloaded it still leads, since it remembers nothing', () => {
    const hub = createFigureTickHub()
    const main = windowOf(1)
    hub.register(main, TICK_RANKS.app)
    hub.register(main, TICK_RANKS.app)
    expect(leadership(main)).toEqual([true, true])
    expect(hub.size()).toBe(1)
  })

  it('does not tell a reloading window that does not lead', () => {
    const hub = createFigureTickHub()
    const main = windowOf(1)
    const project = windowOf(2)
    hub.register(main, TICK_RANKS.app)
    hub.register(project, TICK_RANKS.window)
    hub.register(project, TICK_RANKS.window)
    expect(leadership(project)).toEqual([])
  })

  it('moves on from a window destroyed without saying goodbye', () => {
    const hub = createFigureTickHub()
    const main = windowOf(1)
    const project = windowOf(2)
    hub.register(main, TICK_RANKS.app)
    hub.register(project, TICK_RANKS.window)
    main.destroy()
    hub.tick()
    expect(hub.leader()).toBe(2)
    expect(hub.size()).toBe(1)
    expect(ticks(main)).toBe(0)
    expect(ticks(project)).toBe(1)
  })

  it('reports when there is a leader and when there is none, so the clock can stop', () => {
    const changes: (number | null)[] = []
    const hub = createFigureTickHub({ onLeaderChange: (id) => changes.push(id) })
    const main = windowOf(1)
    const project = windowOf(2)
    hub.register(main, TICK_RANKS.app)
    hub.register(project, TICK_RANKS.window)
    hub.unregister(1)
    hub.unregister(2)
    hub.tick()
    expect(changes).toEqual([1, 2, null])
    expect(hub.leader()).toBeNull()
  })

  it('sends nothing to a window that stopped offering', () => {
    const hub = createFigureTickHub()
    const main = windowOf(1)
    hub.register(main, TICK_RANKS.app)
    hub.unregister(1)
    hub.tick()
    expect(ticks(main)).toBe(0)
  })

  it('reads the kind a window names, and puts an unknown one last', () => {
    expect(tickRankFrom('app')).toBe(TICK_RANKS.app)
    expect(tickRankFrom('window')).toBe(TICK_RANKS.window)
    expect(tickRankFrom('side')).toBe(TICK_RANKS.side)
    expect(tickRankFrom('toString')).toBe(TICK_RANKS.side)
    expect(tickRankFrom(undefined)).toBe(TICK_RANKS.side)
  })
})
