/**
 * orcad executes the profile's schedules, as `orca serve` on Electron does. Without this a
 * persisted or migrated automation lists fine but never runs, and "Run now" has no service.
 */
import type { Store } from '../persistence'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { createRuntimeAutomationService } from '../automations/runtime-automation-service'
import { isFinalAutomationRunStatus } from '../../shared/automations-types'

type AutomationStore = Pick<Store, 'listAutomations' | 'listAutomationRuns'>

let stopScheduler: (() => void) | null = null
let researchWatchesBusy: () => boolean = () => false

export function startOrcadAutomations(
  runtime: OrcaRuntimeService,
  store: Store,
  registerCleanup: (cleanup: () => void) => void
): void {
  const service = createRuntimeAutomationService({ store, runtime, headless: true })
  stopScheduler = () => service.stop()
  // Stops before the store flushes, so no run is written after the final profile save.
  registerCleanup(() => service.stop())
  service.start()
  // Why here: `research watch` is this host's other scheduled work. An agent on this host creates
  // its watch with this runtime, so this runtime must check it and wake that agent; the desktop
  // never sees this host's watch file. Loaded late, like the runtime's other heavy modules.
  void import('../research/research-run-watch-service')
    .then((watches) => {
      watches.startResearchRunWatchService(() => runtime)
      researchWatchesBusy = watches.researchWatchesKeepHostBusy
    })
    .catch((error: unknown) => console.warn('[orcad] research watches did not start', error))
}

/** Halts scheduling and in-flight dispatch; a no-op before the service starts. */
export function stopOrcadAutomationScheduler(): void {
  stopScheduler?.()
}

/**
 * Busy while a schedule may fire, a run has not settled or a research watch is still waiting;
 * idling out would skip them.
 */
export function orcadAutomationsKeepHostBusy(store: AutomationStore): boolean {
  return (
    researchWatchesBusy() ||
    store.listAutomations().some((automation) => automation.enabled) ||
    store.listAutomationRuns().some((run) => !isFinalAutomationRunStatus(run.status))
  )
}
