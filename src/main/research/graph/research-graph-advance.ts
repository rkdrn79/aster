import type {
  GraphAttempt,
  GraphNode,
  GraphRecord
} from '../../../research-harness/research-graph-schema.mjs'
import {
  handoffPath,
  noteAttempt,
  settleAttempt
} from '../../../research-harness/research-graph-records.mjs'
import { handoffStatus } from '../../../research-harness/research-graph-report.mjs'
import {
  deriveStates,
  lastAttempt,
  stuckNodes
} from '../../../research-harness/research-graph-state.mjs'
import {
  combineCriteria,
  parseCriterionLines
} from '../../../research-harness/research-graph-verify.mjs'
import {
  FAILURE_SETTLE_MS,
  LAUNCH_GRACE_MS,
  PLACEMENT_RECHECK_MS,
  WORKER_LOST_MS,
  type GraphAdvanceContext,
  type GraphAdvanceResult,
  type GraphPassBudget,
  type GraphRunLaunch,
  type ResearchGraphAdvanceDeps
} from './research-graph-advance-types'
import { dispatchReadyNodes } from './research-graph-dispatch'

// One pass over one research graph: settle what finished, flag what stalled, start what is ready
// within the host's agent and GPU slots. The record is the only state; every change is one locked
// read-modify-write that re-checks its precondition, so a person's decision landing mid-pass wins.

export {
  openAgentAttempts,
  openGpus,
  type GraphAgentCheck,
  type GraphAgentLaunch,
  type GraphAgentLaunchInput,
  type GraphPassBudget,
  type GraphRunCheck,
  type GraphRunCheckInput,
  type GraphRunLaunch,
  type ResearchGraphAdvanceDeps
} from './research-graph-advance-types'

export class ResearchGraphAdvance implements GraphAdvanceContext {
  record: GraphRecord
  readonly waitingFor: GraphAdvanceResult['waitingFor'] = []
  private readonly stuckFlagged: string[] = []

  constructor(
    readonly deps: ResearchGraphAdvanceDeps,
    readonly project: string,
    record: GraphRecord,
    readonly now: Date,
    readonly budget: GraphPassBudget
  ) {
    this.record = record
  }

  async run(): Promise<GraphAdvanceResult> {
    if (!this.record.cancelledAt) {
      await this.checkOpenAttempts()
      await this.flagStuck()
      await dispatchReadyNodes(this)
    }
    return { record: this.record, stuckFlagged: this.stuckFlagged, waitingFor: this.waitingFor }
  }

  /** One locked change; a refused precondition (the record moved on) skips it. */
  async change<T>(change: (record: GraphRecord) => T): Promise<T | null> {
    try {
      const { record, result } = await this.deps.updateGraph(this.project, this.record.id, change)
      this.record = record
      return result
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? error.code : null
      if (code === 'not_ready' || code === 'not_open') {
        this.record = await this.deps.readGraph(this.project, this.record.id)
        return null
      }
      throw error
    }
  }

  settle(
    nodeId: string,
    outcome: 'accepted' | 'failed' | 'retry',
    reason: string | null,
    extra: Partial<GraphAttempt> = {}
  ): Promise<unknown> {
    return this.change((record) =>
      settleAttempt(record, nodeId, { outcome, reason, ...extra }, this.now)
    )
  }

  note(nodeId: string, fields: Partial<GraphAttempt>): Promise<unknown> {
    return this.change((record) => noteAttempt(record, nodeId, fields))
  }

  private elapsed(iso: string | null | undefined): number {
    return iso ? this.now.getTime() - Date.parse(iso) : 0
  }

  private async checkOpenAttempts(): Promise<void> {
    const states = deriveStates(this.record)
    for (const node of this.record.nodes) {
      const last = lastAttempt(node)
      if (states.get(node.id) !== 'running' || !last) {
        continue
      }
      if (last.lane === 'run') {
        await this.checkRunNode(node, last)
      } else if (last.lane === 'agent' || last.lane === 'verify') {
        await this.checkAgentNode(node, last)
      }
    }
  }

  private async checkRunNode(node: GraphNode, last: GraphAttempt): Promise<void> {
    if (last.awaiting) {
      if (this.elapsed(last.awaitingCheckedAt ?? last.startedAt) < PLACEMENT_RECHECK_MS) {
        return
      }
      const launched = await this.deps.launchRun({
        project: this.project,
        graphId: this.record.id,
        node,
        runId: last.runId ?? ''
      })
      await this.afterRunLaunch(node.id, launched)
      return
    }
    const check = await this.deps.checkRun({
      project: this.project,
      graphId: this.record.id,
      nodeId: node.id,
      ref: last.run ?? '',
      pid: last.pid ?? null,
      startedAt: last.startedAt
    })
    if (check.state === 'succeeded') {
      await this.settle(node.id, 'accepted', `Run ${last.run} succeeded`)
    } else if (check.state === 'failed' || check.state === 'cancelled') {
      await this.settle(node.id, 'failed', check.reason ?? `Run ${last.run} ${check.state}`)
    } else if (check.state === 'missing' && this.elapsed(last.startedAt) > LAUNCH_GRACE_MS) {
      await this.settle(
        node.id,
        'failed',
        check.reason ?? `launch_lost: no Run record for ${last.run}`
      )
    } else if (check.progressAt && check.progressAt !== last.progressAt) {
      await this.note(node.id, { progressAt: check.progressAt })
    }
  }

  private async checkAgentNode(node: GraphNode, last: GraphAttempt): Promise<void> {
    const sessionId = last.worker?.sessionId
    if (!sessionId) {
      if (this.elapsed(last.startedAt) > WORKER_LOST_MS) {
        await this.settle(node.id, 'failed', 'worker_lost: the agent never started')
      }
      return
    }
    const check = await this.deps.checkAgent(sessionId)
    if (check.state === 'working') {
      if (last.failureSeenAt || last.missingSince) {
        await this.note(node.id, { failureSeenAt: null, missingSince: null })
      }
      return
    }
    if (check.state === 'missing') {
      if (!last.missingSince) {
        await this.note(node.id, { missingSince: this.now.toISOString() })
      } else if (this.elapsed(last.missingSince) > WORKER_LOST_MS) {
        await this.finishAgent(node, last, 'failed', 'worker_lost: Aster no longer has this agent')
      }
      return
    }
    if (check.outcome === 'success') {
      await this.readAgentHandoff(node, last)
      return
    }
    if (check.outcome === 'cancellation') {
      await this.finishAgent(node, last, 'failed', 'worker_stopped: the agent was stopped')
      return
    }
    // Why wait: the O3 fallback continues a failed turn on the next model of the chain itself.
    if (!last.failureSeenAt) {
      await this.note(node.id, { failureSeenAt: this.now.toISOString() })
    } else if (this.elapsed(last.failureSeenAt) >= FAILURE_SETTLE_MS) {
      await this.finishAgent(
        node,
        last,
        'failed',
        `worker_failed: the agent's turn ended in ${check.outcome ?? 'an unknown state'}`
      )
    }
  }

  private async readAgentHandoff(node: GraphNode, last: GraphAttempt): Promise<void> {
    const path = handoffPath(this.project, this.record.id, node.id)
    const text = await this.deps.readText(path)
    const status = text === null ? null : handoffStatus(text)
    if (last.lane === 'verify') {
      const ids = node.criteria ?? []
      const prose = text && last.token ? parseCriterionLines(text, ids, last.token) : {}
      const criteria = combineCriteria(last.deterministic ?? [], prose)
      await this.finishAgent(node, last, 'accepted', null, { criteria })
      return
    }
    if (!status) {
      await this.finishAgent(
        node,
        last,
        'failed',
        `no_handoff: the agent ended without a STATUS line in ${path}`
      )
    } else if (status.status === 'done') {
      await this.finishAgent(node, last, 'accepted', null)
    } else {
      await this.finishAgent(
        node,
        last,
        'failed',
        status.reason ?? `the agent reported ${status.status}`
      )
    }
  }

  private async finishAgent(
    node: GraphNode,
    last: GraphAttempt,
    outcome: 'accepted' | 'failed',
    reason: string | null,
    extra: Partial<GraphAttempt> = {}
  ): Promise<void> {
    await this.settle(node.id, outcome, reason, extra)
    if (last.worker?.sessionId) {
      await this.deps.clearScope(last.worker.sessionId).catch(() => undefined)
    }
  }

  private async flagStuck(): Promise<void> {
    const states = deriveStates(this.record)
    for (const [nodeId] of stuckNodes(this.record, states, this.now)) {
      const node = this.record.nodes.find((item) => item.id === nodeId)
      if (node && !lastAttempt(node)?.stuckAt) {
        await this.note(nodeId, { stuckAt: this.now.toISOString() })
        this.stuckFlagged.push(nodeId)
      }
    }
  }

  async afterRunLaunch(nodeId: string, launched: GraphRunLaunch): Promise<void> {
    if (launched.state === 'launched') {
      await this.note(nodeId, {
        pid: launched.pid,
        awaiting: null,
        ...(launched.ref ? { run: launched.ref } : {})
      })
    } else if (launched.state === 'awaiting') {
      await this.note(nodeId, {
        awaiting: launched.detail,
        awaitingCheckedAt: this.now.toISOString()
      })
    } else {
      await this.settle(nodeId, 'failed', `launch_failed: ${launched.reason}`)
    }
  }
}
