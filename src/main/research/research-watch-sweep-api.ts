import { randomBytes } from 'node:crypto'
import type { z } from 'zod'
import type { ResearchRunWatchCreated } from '../../shared/research/research-run-agent-status'
import type {
  ResearchSweepCondition,
  ResearchWatch,
  ResearchWatchSweep
} from '../../shared/research/research-run-watch'
import type { ResearchRunWatchParams } from '../../shared/rpc-contract/research-run-params'
import { saveNewResearchWatches, summarizeResearchRunWatch } from './research-watch-records'

const BUILD_CONCURRENCY = 6

export type ResearchWatchBuilder = (
  params: z.infer<typeof ResearchRunWatchParams>
) => Promise<{ watch: ResearchWatch; warnings: string[] }>

/**
 * `research watch --job a,b,c --on all-exit`: one watch per target (each reads its own job or
 * Run, so a wrong id fails the whole sweep before any is saved), tied together by one sweep id.
 * The members watch for `exit`; the sweep decides when to wake the agent, once.
 */
export async function createResearchWatchSweep(
  params: z.infer<typeof ResearchRunWatchParams>,
  kind: 'job' | 'run',
  targets: readonly string[],
  until: readonly ResearchSweepCondition[],
  build: ResearchWatchBuilder
): Promise<ResearchRunWatchCreated> {
  const sweep: ResearchWatchSweep = {
    id: `s-${randomBytes(5).toString('hex')}`,
    until: [...until],
    size: targets.length
  }
  const built: { watch: ResearchWatch; warnings: string[] }[] = []
  for (let from = 0; from < targets.length; from += BUILD_CONCURRENCY) {
    const batch = await Promise.all(
      targets.slice(from, from + BUILD_CONCURRENCY).map(async (target) => {
        try {
          return await build({ ...params, on: ['exit'], [kind]: target })
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error)
          throw new Error(`${kind === 'job' ? 'Job' : 'Run'} ${target}: ${reason}`)
        }
      })
    )
    built.push(...batch)
  }
  const saved = await saveNewResearchWatches(built.map(({ watch }) => ({ ...watch, sweep })))
  const members = saved.watches.map(summarizeResearchRunWatch)
  const kept = saved.watches[0]?.sweep ?? sweep
  return {
    watch: members[0],
    warnings: [...new Set(built.flatMap(({ warnings }) => warnings))],
    sweep: { id: kept.id, until: kept.until, members },
    ...(saved.reused ? { reused: true } : {}),
    ...(saved.replaced.length ? { replaced: saved.replaced } : {})
  }
}
