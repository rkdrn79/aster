import { z } from 'zod'
import { quotePosixShell } from '../shell-argument-quoting'

/**
 * The per-project host map, `<record root>/hosts.json` (`aster_hosts/v1`): where the project's
 * code goes on each other server, where its datasets already are, and how to activate its
 * environment there. The person writes it; a Run sent to another server may only go to a server
 * named here, and only to the paths named here.
 */
export const RESEARCH_HOSTS_SCHEMA = 'aster_hosts/v1'
export const RESEARCH_HOSTS_FILE = 'hosts.json'

const posixPath = z
  .string()
  .trim()
  .min(2)
  .max(4096)
  .refine((path) => path.startsWith('/'), 'Use an absolute path (starting with /)')
  .refine((path) => !/[\0\n\r]/.test(path), 'A path cannot contain line breaks')
  .refine((path) => !path.split('/').includes('..'), 'A path cannot contain ..')

const identifier = z.string().trim().min(1).max(120)
/** A dataset id is a word, so it can travel through a shell and a log line unchanged. */
export const researchDatasetIdSchema = z
  .string()
  .regex(/^[\w.+-]{1,120}$/, 'Use letters, digits and . _ + - for a dataset id')
const moduleName = z
  .string()
  .trim()
  .regex(/^[\w./+-]{1,120}$/, 'Use a module name such as cuda/12.1')

/** At most one way to activate the environment: a conda env, a venv, or modules to load. */
export const researchHostEnvSchema = z
  .object({
    conda: identifier.regex(/^[\w./+-]+$/, 'Use a conda environment name or path').optional(),
    venv: posixPath.optional(),
    module: z.union([moduleName, z.array(moduleName).min(1).max(20)]).optional()
  })
  .strict()
  .refine(
    (env) => [env.conda, env.venv, env.module].filter((value) => value !== undefined).length <= 1,
    'Name one of conda, venv or module'
  )
export type ResearchHostEnv = z.infer<typeof researchHostEnvSchema>

export const researchHostEntrySchema = z
  .object({
    /** The folder on that server Aster may create `.aster-remote/` in. */
    base: posixPath,
    /** Dataset id → where it already is on that server. Aster never copies a dataset. */
    datasets: z.record(researchDatasetIdSchema, posixPath).default({}),
    env: researchHostEnvSchema.default({})
  })
  .strict()
export type ResearchHostEntry = z.infer<typeof researchHostEntrySchema>

export const researchHostsDocumentSchema = z
  .object({
    schema: z.literal(RESEARCH_HOSTS_SCHEMA).optional(),
    servers: z.record(identifier, researchHostEntrySchema)
  })
  .strict()
export type ResearchHostsDocument = z.infer<typeof researchHostsDocumentSchema>

export type ResearchHostsRead =
  | { ok: true; document: ResearchHostsDocument }
  | { ok: false; message: string }

/** Reads the file's text; every problem is a sentence the person can act on. */
export function parseResearchHostsFile(text: string | null, where: string): ResearchHostsRead {
  if (text === null) {
    return {
      ok: false,
      message: `There is no ${where}. Create it to say which other servers this project may run on, for example {"schema":"${RESEARCH_HOSTS_SCHEMA}","servers":{"my-gpu-box":{"base":"/scratch/me","datasets":{"imagenet":"/data/imagenet"},"env":{"conda":"torch"}}}}.`
    }
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, message: `${where} is not valid JSON.` }
  }
  const parsed = researchHostsDocumentSchema.safeParse(json)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    const at = issue?.path.length ? ` at ${issue.path.join('.')}` : ''
    return {
      ok: false,
      message: `${where} is not an ${RESEARCH_HOSTS_SCHEMA} file${at}: ${issue?.message ?? 'invalid'}.`
    }
  }
  return { ok: true, document: parsed.data }
}

/** The entry for a server, by the name it is written under (case-insensitive). */
export function findResearchHostEntry(
  document: ResearchHostsDocument,
  names: readonly (string | undefined)[]
): { name: string; entry: ResearchHostEntry } | null {
  const wanted = names
    .filter((name): name is string => Boolean(name))
    .map((name) => name.toLowerCase())
  for (const [name, entry] of Object.entries(document.servers)) {
    if (wanted.includes(name.toLowerCase())) {
      return { name, entry }
    }
  }
  return null
}

/** Shell lines that activate the environment, or none; each is safe under `set -e`-less `sh`. */
export function researchHostActivationLines(env: ResearchHostEnv): string[] {
  if (env.conda) {
    const name = quotePosixShell(env.conda)
    return [
      '__aster_conda_sh="$(conda info --base 2>/dev/null)/etc/profile.d/conda.sh"',
      '[ -f "$__aster_conda_sh" ] && . "$__aster_conda_sh"',
      `conda activate ${name}`
    ]
  }
  if (env.venv) {
    // Why the test first: `.` of a missing file ends a POSIX shell outright.
    const activate = quotePosixShell(`${env.venv.replace(/\/+$/, '')}/bin/activate`)
    return [`[ -f ${activate} ] && . ${activate}`]
  }
  if (env.module) {
    const modules = typeof env.module === 'string' ? [env.module] : env.module
    return [
      'type module >/dev/null 2>&1 || { [ -f /etc/profile.d/modules.sh ] && . /etc/profile.d/modules.sh; }',
      `module load ${modules.map(quotePosixShell).join(' ')}`
    ]
  }
  return []
}

/** What the person reads for the environment, e.g. `conda torch`; null when none is set. */
export function describeResearchHostEnv(env: ResearchHostEnv): string | null {
  if (env.conda) {
    return `conda ${env.conda}`
  }
  if (env.venv) {
    return `venv ${env.venv}`
  }
  if (env.module) {
    return `module ${typeof env.module === 'string' ? env.module : env.module.join(' ')}`
  }
  return null
}
