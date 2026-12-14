import { describe, expect, it, vi } from 'vitest'
import { nativeChatStructuredStopControls } from './native-chat-structured-stop-controls'

type Controller = Parameters<typeof nativeChatStructuredStopControls>[0]

const BACKGROUND_TASK = { id: 'task-1' }

function controller(overrides: Partial<Record<keyof Controller, unknown>> = {}): Controller {
  const value = {
    canStop: true,
    stopPressed: false,
    stop: vi.fn(async () => ({ cancelled: true })),
    queuedMessages: { steerNewest: () => false },
    sendsQueue: false,
    queueSendsNext: false,
    sendsSteer: true,
    queueKeyQueues: true,
    backgroundTasks: { tasks: [], supportsStop: true, offersStopAll: false },
    stopBackgroundTask: vi.fn(async () => ({ cancelled: true })),
    ...overrides
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the controls read only the fields set here; `queuedMessages` only for `steerNewest`, `backgroundTasks` only for its tasks and stops.
  return value as unknown as Controller
}

describe("the chat's composer controls while the agent works", () => {
  it('say Enter steers, naming the queue key where the host queues', () => {
    expect(nativeChatStructuredStopControls(controller(), false).composer.whileWorking).toBe(
      'steer-or-queue'
    )
    expect(
      nativeChatStructuredStopControls(controller({ queueKeyQueues: false }), false).composer
        .whileWorking
    ).toBe('steer')
  })

  it('say a message queues where it must wait, and nothing once a Stop is being made', () => {
    const queues = controller({ sendsQueue: true, sendsSteer: false })
    expect(nativeChatStructuredStopControls(queues, false).composer.whileWorking).toBe('queue')
    const stopping = nativeChatStructuredStopControls(queues, true).composer
    expect(stopping.whileWorking).toBeUndefined()
    expect(stopping.afterStop).toBe('queue')
  })

  it('offer stopping background tasks too only while some can be stopped', async () => {
    expect(
      nativeChatStructuredStopControls(controller(), false).composer.onStopWithBackground
    ).toBeUndefined()
    const unstoppable = controller({
      backgroundTasks: { tasks: [BACKGROUND_TASK], supportsStop: false, offersStopAll: false }
    })
    expect(
      nativeChatStructuredStopControls(unstoppable, false).composer.onStopWithBackground
    ).toBeUndefined()

    const owner = controller({
      backgroundTasks: { tasks: [BACKGROUND_TASK], supportsStop: true, offersStopAll: false }
    })
    const { onStopWithBackground } = nativeChatStructuredStopControls(owner, false).composer
    onStopWithBackground?.()
    // The turn's own Stop first, then the background Stop all.
    expect(owner.stop).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(owner.stopBackgroundTask).toHaveBeenCalledWith())
  })

  it('offer nothing more while this press of Stop is still on its way', () => {
    const pressed = controller({
      stopPressed: true,
      backgroundTasks: { tasks: [BACKGROUND_TASK], supportsStop: true, offersStopAll: false }
    })
    expect(
      nativeChatStructuredStopControls(pressed, false).composer.onStopWithBackground
    ).toBeUndefined()
  })
})
