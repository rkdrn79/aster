// The verify node of a research graph, deterministic first. Criteria are claim ids. A criterion is
// `met` when the evidence stage of every Run the claim cites is at least `measured` AND the claim
// audit finds the manuscript value equal to the Run value. Only prose-versus-claim consistency goes
// to a model (a review-cross worker), and only for criteria the records already meet. The
// `CRITERION <id> #<token>: <status>` line format is oh-my-hermes `dag_run.py` (commit 71ce2a0, MIT).
import { randomBytes } from 'node:crypto'
import { auditClaims } from './research-claims.mjs'
import { evidenceFor as runEvidenceFor } from './research-evidence.mjs'
import { stageAtLeast } from './research-evidence-stages.mjs'

const CRITERION_LINE =
  /^[ \t*`-]*CRITERION[ \t]+([A-Za-z0-9][A-Za-z0-9._:-]{0,79})[ \t]+#([A-Za-z0-9]{1,16})[ \t]*:[ \t]*(met|unmet|unobserved)\b(.*)$/i
const CRITERION_LINE_CHARS = 400

/** Whether a Run stage is at least `measured`; unknown and side states (stale too) fail closed. */
export function reachesMeasured(stage) {
  return stageAtLeast('Run', stage, 'measured')
}

/** O1's `evidenceFor(project, '<experiment>/<run>')`; a Run it cannot find is still `planned`. */
export async function runEvidence(project, run, evidenceFor = runEvidenceFor) {
  try {
    return await evidenceFor(project, run)
  } catch (error) {
    if (error?.code === 'run_not_found') {
      return {
        ref: run,
        phase: 'Run',
        stage: 'planned',
        label: 'Run · planned',
        basis: [],
        reason: 'no Run record'
      }
    }
    throw error
  }
}

function criterionResult(id, status, reasons, extra = {}) {
  return { id, status, reasons, ...extra }
}

/** One claim id judged from the records: met, unmet (with reason codes) or unobserved. */
async function judgeClaim(project, claim, evidenceFor) {
  if (!claim) {
    return null
  }
  const reasons = []
  const stated = claim.evidence.filter((item) => item.role === 'stated')
  if (!claim.evidence.length) {
    reasons.push('no_evidence')
  }
  const runs = []
  for (const item of stated.length ? stated : claim.evidence) {
    const evidence = await runEvidence(project, item.run, evidenceFor)
    runs.push({ run: item.run, stage: evidence.stage })
    if (evidence.stage === 'stale') {
      reasons.push(`run_stale:${item.run}`)
    } else if (!reachesMeasured(evidence.stage)) {
      reasons.push(`run_below_measured:${item.run}:${evidence.stage}`)
    }
  }
  if (claim.status === 'missing-evidence') {
    reasons.push('missing_evidence')
  } else if (claim.evidence.some((item) => item.status === 'mismatch')) {
    reasons.push('metrics_differ_from_claim')
  } else if (claim.status === 'stale') {
    reasons.push('metrics_changed')
  }
  const manuscript = claim.manuscript ?? { status: 'unchecked' }
  if (manuscript.status === 'not-found') {
    reasons.push('manuscript_value_differs')
  } else if (manuscript.status === 'file-missing') {
    reasons.push('manuscript_missing')
  }
  const extra = {
    text: claim.text,
    runs,
    manuscript: manuscript.file ?? null,
    values: (manuscript.values ?? []).map((item) => ({ value: item.value, line: item.line }))
  }
  if (reasons.length) {
    return criterionResult(claim.id, 'unmet', reasons, extra)
  }
  if (manuscript.status !== 'found') {
    return criterionResult(claim.id, 'unobserved', ['no_manuscript_location'], extra)
  }
  return criterionResult(claim.id, 'met', [], extra)
}

/** The deterministic check of a verify node's criteria; `evidenceFor` is O1's (shimmed here). */
export async function checkCriteria(
  project,
  criteria,
  { evidenceFor = runEvidenceFor, audit = auditClaims } = {}
) {
  const report = await audit(project)
  const claims = new Map((report.claims ?? []).map((claim) => [claim.id, claim]))
  const results = []
  for (const id of criteria) {
    results.push(
      (await judgeClaim(project, claims.get(id), evidenceFor)) ??
        criterionResult(id, 'unobserved', ['claim_missing'])
    )
  }
  return results
}

/** `CRITERION <id>: <status>` lines, with the reason codes after a dash when there are any. */
export function criterionLines(results) {
  return results.map(
    (result) =>
      `CRITERION ${result.id}: ${result.status}${result.reasons.length ? ` — ${result.reasons.join(', ')}` : ''}`
  )
}

export function attemptToken() {
  return randomBytes(3).toString('hex')
}

/** The statuses a review worker wrote with this attempt's token; other ids and tokens are ignored. */
export function parseCriterionLines(text, ids, token) {
  const found = {}
  for (const raw of text.split('\n')) {
    const match = CRITERION_LINE.exec(raw.slice(0, CRITERION_LINE_CHARS))
    if (match && ids.includes(match[1]) && match[2].toLowerCase() === token.toLowerCase()) {
      found[match[1]] = {
        status: match[3].toLowerCase(),
        note: match[4].replace(/^[\s:\u2013\u2014-]+/, '').trim()
      }
    }
  }
  return found
}

/**
 * The final status per criterion: the records decide first; a met criterion the prose review
 * marks unmet, or leaves unread, is not met.
 */
export function combineCriteria(results, prose = null) {
  return Object.fromEntries(
    results.map((result) => {
      if (result.status !== 'met' || prose === null) {
        return [result.id, { status: result.status, reasons: result.reasons }]
      }
      const read = prose[result.id]
      if (!read) {
        return [result.id, { status: 'unobserved', reasons: ['prose_unread'] }]
      }
      return read.status === 'met'
        ? [result.id, { status: 'met', reasons: [] }]
        : [
            result.id,
            {
              status: read.status,
              reasons: [`prose_${read.status}${read.note ? `: ${read.note.slice(0, 120)}` : ''}`]
            }
          ]
    })
  )
}

/** The review-cross worker's task: only prose against the claims the records already meet. */
export function proseReviewPrompt(results, { token, handoff }) {
  const met = results.filter((result) => result.status === 'met')
  const lines = met.map((result) => {
    const where = result.manuscript
      ? `${result.manuscript}${result.values[0]?.line ? `:${result.values[0].line}` : ''}`
      : 'the manuscript'
    return `- ${result.id}: "${result.text}" (${where}; value ${result.values.map((item) => item.value).join(', ')})`
  })
  return [
    'TASK: Read the manuscript sentences around each claim below and judge only whether the prose says what the number supports: the direction, the comparison, the conditions and any word like "significant" or "reproduced". Aster already checked the numbers against the Runs; do not re-check them.',
    ...lines,
    `DELIVERABLE: ${handoff}, one line per claim, exactly: CRITERION <id> #${token}: met|unmet — <one-sentence reason>. First line of the file: STATUS: done.`,
    'SCOPE: read only; write nothing but that file.',
    'VERIFY: every claim above has one line with this token.',
    'STOP WHEN: the file is written. Then end your turn; Aster settles the node.'
  ].join('\n')
}
