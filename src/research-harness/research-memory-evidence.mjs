import { auditClaims } from './research-claims.mjs'
import { evidenceFor } from './research-evidence.mjs'

/** True when the Run is at evidence stage `verified`; false for any lower stage, a failed Run or an unknown one. */
export async function runIsVerified(project, ref) {
  try {
    return (await evidenceFor(project, ref)).stage === 'verified'
  } catch {
    return false
  }
}

/** The Runs a claim memory stands on: the Run itself, or the Runs a recorded claim cites. */
export async function sourceRunRefs(project, source) {
  if (source.kind === 'run') {
    return [source.ref]
  }
  if (source.kind !== 'claim') {
    return []
  }
  const audit = await auditClaims(project, { id: source.ref }).catch(() => null)
  return [...new Set((audit?.claims?.[0]?.evidence ?? []).map((item) => item.run).filter(Boolean))]
}
