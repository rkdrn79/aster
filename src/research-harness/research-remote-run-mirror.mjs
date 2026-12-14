import { HarnessError } from './research-harness-error.mjs'
import { addProposal, listProposals, markProposalLaunched } from './research-proposals.mjs'

/**
 * The card that asks the person, once, to register a mirror of this project on another server, so
 * Runs there go through their own relay while their computer is off. One card per (project,
 * server); it is raised again only after the last one was used up by a Run.
 */

export function routeText(route) {
  return route === 'relay' ? 'through your relay' : 'through the Aster desktop'
}

function mirrorRationale(registration) {
  const { server, project } = registration
  const home = registration.home ?? 'this server'
  return [
    registration.need === 'no-desktop'
      ? `No Aster desktop is attached to carry Runs of ${project.name} to ${server} now.`
      : `This Run went to ${server} through your Aster desktop, so Runs there stop while your computer is off.`,
    `Registering a mirror lets ${home} send them through your own relay instead, also while your computer is off.`,
    `${server} accepts only Runs of ${project.name}, and only inside the folder you approve.`
  ].join(' ')
}

/**
 * The newest card for this registration: `existing` while it waits or is approved, `declined`
 * when the person said no (they are not asked again), else a new one is raised.
 */
export async function raiseMirrorRegistration(project, options, registration) {
  const { proposals } = await listProposals(project, options.experiment, { state: 'all' })
  const latest = proposals.findLast((item) => item.mirror?.digest === registration.digest)
  if (latest && ['pending', 'approved', 'rejected'].includes(latest.state)) {
    return { proposal: latest, declined: latest.state === 'rejected' }
  }
  const { proposal } = await addProposal(project, {
    experiment: options.experiment,
    title: `Register a mirror on ${registration.server} for ${registration.project.name}`.slice(
      0,
      200
    ),
    rationale: mirrorRationale(registration),
    command: options.command,
    cwd: options.cwd,
    mirror: registration
  })
  return { proposal, declined: false }
}

/** An approved card is spent by the Run that its approval let through. */
export async function spendMirrorCard(project, options, runRef, notice) {
  const { proposals } = await listProposals(project, options.experiment, { state: 'approved' })
  const card = proposals.findLast((item) => item.mirror && item.command === options.command)
  if (card) {
    await markProposalLaunched(project, { id: card.id, run: runRef }).catch((error) =>
      notice(`could not record the launch of ${card.id}: ${error.message}`)
    )
  }
}

export function declinedMirrorError(registration, proposal) {
  const note = proposal.decision?.note ? `: ${proposal.decision.note}` : ''
  return new HarnessError(
    'remote_declined',
    `Not started. The person declined registering a mirror on ${registration.server}${note}, and no Aster desktop is attached to carry the Run. Do not ask again unchanged; ask what they want instead.`
  )
}

export function awaitingRegistrationText(remote) {
  return [
    `Not started: ${remote.registration.server} has no registered mirror for this project, and no Aster desktop is attached to carry the Run.`,
    `Aster shows a card asking the person to register one, once; after that Runs to ${remote.registration.server} go through their own relay, also while their computer is off.`,
    'End your turn now; Aster tells you when it is decided. If approved, run this same command again.'
  ].join('\n')
}

export function mirrorOfferLine(registration) {
  return `Would ask the person to register a mirror on ${registration.server} (none is registered for this project).`
}
