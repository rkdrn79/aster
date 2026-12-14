import { translate } from '@/i18n/i18n'
import { callRuntimeRpc } from '@/runtime/runtime-rpc-client'
import { parseExecutionHostId } from '../../../../shared/execution-host'
import {
  getOrcadSshDeployment,
  type PublicKnownRuntimeEnvironment
} from '../../../../shared/runtime-environments'
import type { RuntimeClientTarget } from '../../../../shared/runtime-client-target'
import {
  researchMirrorAdmitResultSchema,
  researchMirrorTermsSchema,
  type ResearchMirrorListing,
  type ResearchMirrorRequest,
  type ResearchMirrorTerms
} from '../../../../shared/research/research-mirror'
import { researchErrorText } from './research-error-text'

// Registering a mirror: the person's desktop admits it on the target server (B), then hands B's
// answer to the home server (A). Both ends must hold it, so a half-made one is taken back.

/** One call to a server's runtime; tests pass a fake. */
export type ResearchMirrorCall = <T>(
  target: RuntimeClientTarget,
  method: string,
  params: unknown
) => Promise<T>

/** Admit may wait on B's relay, so it gets longer than a plain read. */
const MIRROR_CALL_TIMEOUT_MS = 60_000

export const callResearchMirror: ResearchMirrorCall = (target, method, params) =>
  callRuntimeRpc(target, method, params, { timeoutMs: MIRROR_CALL_TIMEOUT_MS })

const ID_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

/** `mir_` and 12 base64url characters; 256 is a multiple of 64, so each byte maps evenly. */
export function mintResearchMirrorId(
  fill: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array = (bytes) => crypto.getRandomValues(bytes)
): string {
  const bytes = fill(new Uint8Array(12))
  return `mir_${Array.from(bytes, (byte) => ID_ALPHABET[byte & 63]).join('')}`
}

export type ResearchMirrorServer = Pick<
  PublicKnownRuntimeEnvironment,
  'id' | 'name' | 'orcadDeployment' | 'sshAccess'
>

/**
 * The server the agent named with `--on`, among the servers this desktop knows: by the name the
 * person gave it, then by the SSH host it runs on, case-insensitively.
 */
export function findResearchMirrorServer<T extends ResearchMirrorServer>(
  name: string,
  environments: readonly T[],
  sshTargetLabels: ReadonlyMap<string, string>
): T | null {
  const wanted = name.trim().toLowerCase()
  const same = (value: string | undefined): boolean => value?.trim().toLowerCase() === wanted
  const sshTarget = (environment: T): string | undefined =>
    getOrcadSshDeployment(environment)?.sshTargetId ?? environment.sshAccess?.sshTargetId
  return (
    environments.find((environment) => same(environment.name)) ??
    environments.find((environment) => {
      const targetId = sshTarget(environment)
      return targetId !== undefined && (same(sshTargetLabels.get(targetId)) || same(targetId))
    }) ??
    environments.find((environment) => environment.id === name) ??
    null
  )
}

export type ResearchMirrorEnds = {
  home: RuntimeClientTarget
  /** The home server's name in this desktop; null for this computer. */
  homeName: string | null
  target: RuntimeClientTarget
}

/** Where the chat's project lives and the server it wants to send Runs to, or why neither works. */
export function resolveResearchMirrorEnds(input: {
  hostId: string
  server: string
  environments: readonly ResearchMirrorServer[]
  sshTargetLabels: ReadonlyMap<string, string>
}): ResearchMirrorEnds | { problem: string } {
  const host = parseExecutionHostId(input.hostId)
  if (!host || host.kind === 'ssh') {
    return {
      problem: translate(
        'research.mirror.homeUnsupported',
        'This project is not on an Aster server, so it cannot hold a mirror'
      )
    }
  }
  const homeEnvironment =
    host.kind === 'runtime'
      ? (input.environments.find((environment) => environment.id === host.environmentId) ?? null)
      : null
  const target = findResearchMirrorServer(input.server, input.environments, input.sshTargetLabels)
  if (!target) {
    return {
      problem: translate(
        'research.mirror.serverUnknown',
        'Aster does not know a server named {{server}}. Connect to it once, then register again',
        { server: input.server }
      )
    }
  }
  if (host.kind === 'runtime' && target.id === host.environmentId) {
    return {
      problem: translate(
        'research.mirror.sameServer',
        'The project is already on {{server}}; it needs no mirror there',
        { server: input.server }
      )
    }
  }
  return {
    home:
      host.kind === 'runtime'
        ? { kind: 'environment', environmentId: host.environmentId }
        : { kind: 'local' },
    homeName: homeEnvironment?.name ?? null,
    target: { kind: 'environment', environmentId: target.id }
  }
}

/** What the person edits on the card before registering. */
export type ResearchMirrorForm = {
  base: string
  maxGpus: string
  maxHours: string
}

export type ResearchMirrorFormProblems = Partial<Record<keyof ResearchMirrorForm, string>>

/** Why a folder cannot be the mirror's base, in the words the card shows; null when it can. */
export function researchMirrorFolderProblem(value: string): string | null {
  const path = value.trim()
  if (!path) {
    return translate('research.mirror.folderRequired', 'Name a folder on the server')
  }
  if (!path.startsWith('/') || path.length < 2) {
    return translate('research.mirror.folderAbsolute', 'Use a full path that starts with /')
  }
  if (/[\0\n\r]/.test(path) || path.split('/').includes('..')) {
    return translate('research.mirror.folderPlain', 'Use a plain path, without .. or line breaks')
  }
  return null
}

/** `''` is no cap; else a whole number inside the range. */
function capOf(value: string, min: number, max: number): number | null | 'invalid' {
  const text = value.trim()
  if (!text) {
    return null
  }
  const number = Number(text)
  return /^\d+$/.test(text) && number >= min && number <= max ? number : 'invalid'
}

const MAX_GPUS = 64
const MAX_HOURS = 24 * 30

export function researchMirrorFormProblems(form: ResearchMirrorForm): ResearchMirrorFormProblems {
  const problems: ResearchMirrorFormProblems = {}
  const folder = researchMirrorFolderProblem(form.base)
  if (folder) {
    problems.base = folder
  }
  if (capOf(form.maxGpus, 0, MAX_GPUS) === 'invalid') {
    problems.maxGpus = translate('research.mirror.gpusRange', 'A whole number from 0 to {{max}}', {
      max: MAX_GPUS
    })
  }
  if (capOf(form.maxHours, 1, MAX_HOURS) === 'invalid') {
    problems.maxHours = translate(
      'research.mirror.hoursRange',
      'A whole number from 1 to {{max}}',
      { max: MAX_HOURS }
    )
  }
  return problems
}

/** The terms both servers keep, from the agent's request and the person's edits. */
export function researchMirrorTerms(
  request: ResearchMirrorRequest,
  form: ResearchMirrorForm,
  homeLabel: string
): ResearchMirrorTerms {
  const gpus = capOf(form.maxGpus, 0, MAX_GPUS)
  const hours = capOf(form.maxHours, 1, MAX_HOURS)
  return researchMirrorTermsSchema.parse({
    project: request.project,
    home: { label: homeLabel },
    // Why the agent's name: the home server finds the mirror by the name `--on` gives.
    target: { label: request.server },
    base: form.base.trim(),
    datasets: request.datasets,
    env: request.env,
    maxGpus: gpus === 'invalid' ? null : gpus,
    maxHours: hours === 'invalid' ? null : hours
  })
}

/**
 * Admits the mirror on the target, then adopts B's answer on the home server. When the home
 * refuses (its relay is off, or not the one B uses), the target's half is revoked again.
 */
export async function registerResearchMirror(
  input: {
    home: RuntimeClientTarget
    target: RuntimeClientTarget
    terms: ResearchMirrorTerms
    /** The target's name, for the message when undoing its half fails too. */
    server: string
    id?: string
  },
  call: ResearchMirrorCall = callResearchMirror
): Promise<ResearchMirrorListing> {
  const id = input.id ?? mintResearchMirrorId()
  const answer = await call<unknown>(input.target, 'researchMirror.admit', {
    id,
    terms: input.terms
  })
  try {
    // Why parsed: the target may run another Aster version; a shape this one cannot read is undone.
    const admitted = researchMirrorAdmitResultSchema.parse(answer)
    // Why B's own copy: the home keeps exactly what the target agreed to, with its time.
    const { role: _role, ...mirror } = admitted.mirror
    const adopted = await call<{ mirror: ResearchMirrorListing }>(
      input.home,
      'researchMirror.adopt',
      { mirror, connection: admitted.connection }
    )
    return adopted.mirror
  } catch (cause) {
    const refused = researchErrorText(cause)
    try {
      await call(input.target, 'researchMirror.revoke', { id })
    } catch {
      throw new Error(
        translate(
          'research.mirror.rollbackFailed',
          '{{reason}}. {{server}} still lists the mirror; revoke it in Settings, Research',
          { reason: refused.replace(/[.\s]+$/, ''), server: input.server }
        )
      )
    }
    throw new Error(refused)
  }
}
