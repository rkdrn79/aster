// Each Run's config identity apart from its seed, read for an Experiment's Results rows. An
// Experiment with hundreds of Runs on a server used to read every config at once (a stat, a chunk
// and a stat each) and again whenever its Run list changed, which alone fills the server's call
// queue. Reads now go a few at a time, stop when the view goes away, and are remembered per Run.

import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import { mapWithConcurrency } from '../../../../shared/map-with-concurrency'
import { readResearchTextFile } from './research-file-reader'
import { configSeedKey } from './research-experiment-notebook-results'

/** Config reads in flight at once for one Results table. */
const CONFIG_SEED_READS_AT_ONCE = 4
/** Runs remembered across Experiments; a Run's config is written once, when it launches. */
const REMEMBERED_RUNS = 4096

type SeedKeyRun = Pick<ResearchRunRecord, 'id' | 'configPath'> &
  Parameters<typeof readResearchTextFile>[0]

const remembered = new Map<string, string | null>()

function remember(key: string, value: string | null): void {
  remembered.set(key, value)
  if (remembered.size > REMEMBERED_RUNS) {
    const oldest = remembered.keys().next().value
    if (oldest !== undefined) {
      remembered.delete(oldest)
    }
  }
}

/**
 * Run id → seed key (null for a config that is unreadable or not JSON). Each config is read once:
 * a later call reads only Runs it has not seen, a few at a time, and none once `live` says the
 * view is gone. A read that fails is not remembered, so the next pass tries it again.
 */
export async function readConfigSeedKeys(
  runs: readonly SeedKeyRun[],
  live: () => boolean = () => true
): Promise<Map<string, string | null>> {
  const withConfig = runs.filter((run) => run.configPath)
  const entries = await mapWithConcurrency(
    withConfig,
    CONFIG_SEED_READS_AT_ONCE,
    async (run): Promise<[string, string | null]> => {
      const cacheKey = `${run.id}\u0000${run.configPath}`
      if (remembered.has(cacheKey)) {
        return [run.id, remembered.get(cacheKey) ?? null]
      }
      if (!live()) {
        return [run.id, null]
      }
      const content = await readResearchTextFile(run, run.configPath ?? '').catch(() => null)
      if (content === null) {
        return [run.id, null]
      }
      const seedKey = configSeedKey(content)
      remember(cacheKey, seedKey)
      return [run.id, seedKey]
    }
  )
  return new Map(entries)
}

export function forgetConfigSeedKeysForTests(): void {
  remembered.clear()
}
