import { usePhoneInboxDecision } from '../use-phone-inbox-decision'
import { PhoneInboxDecisionState } from '../PhoneInboxSheetKit'
import { PhoneInboxSheetBody } from './index'
import { createFixtureHosts, FIXTURE_NOW, type FixtureHostHandler } from '../phone-inbox-fixtures'
import type { PhoneInboxEntry } from '../phone-inbox-model'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import type { ResearchInboxItem } from '../../../../../shared/research/research-inbox'

export { FIXTURE_NOW }

/** One kind's sheet body with the decision state under it, as the sheet container draws it. */
export function SheetHarness({
  entry,
  api
}: {
  entry: PhoneInboxEntry
  api: ReturnType<typeof createFixtureHosts>
}): React.JSX.Element {
  const decision = usePhoneInboxDecision(entry, api)
  return (
    <div>
      <PhoneInboxSheetBody entry={entry} decision={decision} api={api} />
      <PhoneInboxDecisionState decision={decision} />
      <output data-phase={decision.phase.name}>
        {decision.phase.name === 'done' ? (decision.phase.receipt ?? 'recorded') : ''}
      </output>
    </div>
  )
}

export const entryOf = (
  item: ResearchInboxItem,
  hostId = 'vega',
  hostName = 'VEGA'
): PhoneInboxEntry => ({
  hostId,
  hostName,
  item
})

export function proposalRecord(overrides: Partial<ResearchProposal> = {}): ResearchProposal {
  return {
    id: 'proposal-3',
    at: '2026-12-15T09:00:00.000Z',
    experiment: 'lora-rank',
    title: 'Rerun with seed 2',
    rationale: 'The first seed landed far from the other two.',
    command: 'run exec --name seed-2 -- python train.py --seed 2',
    cwd: null,
    configChanges: { seed: 2 },
    findings: ['finding-1'],
    runs: ['lora-rank/run-1'],
    state: 'pending',
    decision: null,
    launchedRun: null,
    needsCode: false,
    handoff: null,
    ...overrides
  }
}

/** A server that lists these records and answers every decide with `answer`. */
export function serverWith(
  records: Record<string, FixtureHostHandler>,
  options: { offline?: boolean; hostId?: string; name?: string } = {}
): ReturnType<typeof createFixtureHosts> {
  const hostId = options.hostId ?? 'vega'
  const api = createFixtureHosts({
    [hostId]: {
      name: options.name ?? 'VEGA',
      handler: (method, params) => {
        const handler =
          records[method] ??
          (method === 'researchInbox.list'
            ? () => ({ items: [], unreadable: [], at: '' })
            : undefined)
        if (!handler) {
          throw new Error(`unscripted ${method}`)
        }
        return handler(method, params)
      }
    }
  })
  api.setOffline(hostId, options.offline === true)
  return api
}

/** The last call that is not the inbox re-listing every answer triggers. */
export const lastCall = (api: ReturnType<typeof createFixtureHosts>) =>
  api.calls.findLast((call) => call.method !== 'researchInbox.list')
