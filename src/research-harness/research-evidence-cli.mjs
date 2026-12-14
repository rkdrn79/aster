import { evidenceProse } from './research-evidence-stages.mjs'
import { evidenceFor } from './research-evidence.mjs'

export const commands = {
  evidence: {
    spec: { positionals: 1 },
    run: ({ project, positionals }) => evidenceFor(project, positionals[0])
  }
}

function basisLine(item) {
  const hash = item.hash ? ` sha256:${item.hash.slice(0, 12)}` : ''
  return `  ${item.kind} ${item.ref}${hash}${item.at ? ` at ${item.at}` : ''}`
}

export function evidenceText(result) {
  const lines = [
    `${result.ref}: ${result.label}`,
    evidenceProse(result.phase, result.stage),
    result.basis.length ? 'Basis (records, not agent text):' : 'Basis: none recorded',
    ...result.basis.map(basisLine)
  ]
  if (result.reason) {
    lines.splice(2, 0, `Held back: ${result.reason}`)
  }
  return lines.join('\n')
}

export const textOutput = { evidence: evidenceText }

export const usage = `
Evidence stages (computed from run.json, the metrics file and the claim audit; never from what an agent says)
  evidence EXPERIMENT/RUN | claim:ID     The stage of a Run (planned, launched, running, reported,
                                         measured, verified; failed, blocked, cancelled, stale) or
                                         of a claim (proposed, linked, supported, audited), with
                                         the records it rests on. An exit counts only when run exec
                                         itself captured it. Never write above the stage
`
