/**
 * orcad executes the profile's schedules, as `orca serve` on Electron does. Without this a
 * persisted or migrated automation lists fine but never runs, and "Run now" has no service.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { Store } from '../persistence'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import { ORCAD_RESEARCH_HARNESS_CLI_FILENAME } from '../../shared/orcad-artifacts'
import { resolveOrcadInstallRoot } from './orcad-app-paths'
import { createRuntimeAutomationService } from '../automations/runtime-automation-service'
import { isFinalAutomationRunStatus } from '../../shared/automations-types'
import { registerOrcadKeepAliveReason } from './orcad-keep-alive'
import { installResearchRunIndexForHarness } from '../research/research-run-index'

type AutomationStore = Pick<Store, 'listAutomations' | 'listAutomationRuns'>

let stopScheduler: (() => void) | null = null
let researchWatchesBusy: () => boolean = () => false

export function startOrcadAutomations(
  runtime: OrcaRuntimeService,
  store: Store,
  registerCleanup: (cleanup: () => void) => void
): void {
  // Harness code this host runs in-process reads catalogs through the Run index, like its RPCs.
  installResearchRunIndexForHarness()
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
      watches.startResearchRunWatchService(() => runtime, {
        getWakeMode: () => store.getSettings().researchWatchWakeMode
      })
      researchWatchesBusy = watches.researchWatchesKeepHostBusy
    })
    .catch((error: unknown) => console.warn('[orcad] research watches did not start', error))
  // Research graphs run here too, so a graph keeps going with the desktop closed.
  void import('../research/graph/research-graph-service')
    .then((graphs) => {
      graphs.startResearchGraphService({
        getRuntime: () => runtime,
        getWakeMode: () => store.getSettings().researchWatchWakeMode,
        getUserChains: () => store.getSettings().researchModelChains,
        harnessCli: () => orcadResearchHarnessCli()
      })
      // Why a reason of its own: a graph waiting on the person must not hold the host for ever.
      registerOrcadKeepAliveReason({ name: 'graphs', busy: graphs.researchGraphsKeepHostBusy })
    })
    .catch((error: unknown) => console.warn('[orcad] research graphs did not start', error))
  // Aster's own workers and the schedulers that need no desktop: the art director an agent asks
  // for, what a phone starts, held GPU jobs, linked SLURM jobs and the end of every Run. Mac-off
  // work (docs/ASTER-MAC-OFF.md D2, D3): these run here whether or not a desktop is connected.
  void import('../research/workers/research-worker-host')
    .then((workers) => {
      workers.startResearchWorkerService({
        getRuntime: () => runtime,
        getUserChains: () => store.getSettings().researchModelChains,
        harnessCli: () => orcadResearchHarnessCli()
      })
      registerOrcadKeepAliveReason({ name: 'workers', busy: workers.researchWorkersKeepHostBusy })
    })
    .catch((error: unknown) => console.warn('[orcad] research workers did not start', error))
  void import('../research/workers/research-run-end-host')
    .then((ends) => ends.startResearchRunEndService(() => runtime))
    .catch((error: unknown) => console.warn('[orcad] Run-end events did not start', error))
  void import('../research/research-gpu-scheduler')
    .then((gpu) => {
      // Release held jobs every minute and read linked SLURM jobs every two, as the desktop does
      // while it runs; here it is what keeps an over-budget job from staying held all night.
      gpu.startResearchGpuDispatcher({ releaseEveryMs: 60_000, trackEveryMs: 120_000 })
    })
    .catch((error: unknown) => console.warn('[orcad] GPU release did not start', error))
  // Figure previews too, for this host's projects, whenever the desktop is not rendering them.
  void import('../research/figure-host/figure-host-start')
    .then((figures) => {
      const stop = figures.startOrcadFigureHost(store, resolveOrcadInstallRoot())
      if (stop) {
        registerCleanup(() => void stop())
      }
    })
    .catch((error: unknown) => console.warn('[orcad] figure previews did not start', error))
}

/** The harness an orcad slot ships beside its bundle (`research-harness/cli.mjs`). */
function orcadResearchHarnessCli(): string | null {
  try {
    const cli = join(resolveOrcadInstallRoot(), ...ORCAD_RESEARCH_HARNESS_CLI_FILENAME.split('/'))
    return existsSync(cli) ? cli : null
  } catch {
    return null
  }
}

/** Halts scheduling and in-flight dispatch; a no-op before the service starts. */
export function stopOrcadAutomationScheduler(): void {
  stopScheduler?.()
}

/**
 * Busy while a schedule may fire, a run has not settled or a research watch is still waiting;
 * idling out would skip them. Graphs, workers, held jobs, SLURM links, mirror Runs and the phone
 * are counted too, each under a cap, by the keep-alive probes (orcad-keep-alive.ts).
 */
export function orcadAutomationsKeepHostBusy(store: AutomationStore): boolean {
  return (
    researchWatchesBusy() ||
    store.listAutomations().some((automation) => automation.enabled) ||
    store.listAutomationRuns().some((run) => !isFinalAutomationRunStatus(run.status))
  )
}
