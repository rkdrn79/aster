import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { projectLayout } from '../../../research-harness/research-layout.mjs'
import { figureWorkFolder } from '../../../research-harness/research-figures-locations.mjs'
import {
  figuresFolderFor,
  isFigureSlug
} from '../../../research-harness/research-figures-model.mjs'
import { isAgentSessionId } from '../../../shared/agent-session-record'
import { resolveResearchWorkspacePath, type ResearchProjectRoot } from '../research-project-files'

// Careful drawing's art director, started by the host (docs/ASTER-MAC-OFF.md D2). `figures careful
// --review` writes `wantCritic` into the figure's record; this finds the asks no art director
// answers yet, so the host starts the chat with no desktop window open. The reading mirrors the
// renderer's watch (`research-figure-careful.ts`), and the files it writes are the ones the
// harness reads (`research-figures-careful.mjs`: `.careful/<slug>.critic.json` and
// `.careful/<slug>.critic-error.json`).

/** An ask older than this belongs to an agent that is gone, and is left unstarted. */
export const WANTED_CRITIC_FRESH_MS = 60 * 60_000

export type WantedCritic = {
  /** The figure's folder, project-relative with `/`. */
  folder: string
  slug: string
  /** The record's `wantCritic`: when the agent asked. */
  wantCritic: string
  /** The record's `wantCriticBy`: the chat that asked, which the art director works for. Null for
   *  an ask a harness older than 1.4.3 wrote, or one made from a plain shell. */
  askedBy: string | null
}

type Critic = { address: string; agent: string; startedAt: string; served?: string }

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return null
  }
}

function field(value: unknown, key: string): unknown {
  return value && typeof value === 'object' ? Reflect.get(value, key) : undefined
}

/** The folders a project's figures live in: its working one, and the one beside the manuscript. */
export async function figureFoldersOf(project: string): Promise<string[]> {
  const layout = projectLayout(project)
  const catalog = await readJson(path.join(project, layout.root, 'project.json'))
  if (catalog === null) {
    return []
  }
  const source = field(field(catalog, 'manuscript'), 'source')
  let paper = 'paper/figures'
  try {
    paper = figuresFolderFor(typeof source === 'string' ? source : 'paper/main.tex')
  } catch {
    paper = 'paper/figures'
  }
  const work = figureWorkFolder(layout.root)
  return work === paper ? [work] : [work, paper]
}

/** Whether this critic file answers the ask: its `served` names the ask; an older file compares times. */
export function criticAnswersWant(critic: Critic | null, wantCritic: string): boolean {
  if (!critic) {
    return false
  }
  return critic.served ? critic.served === wantCritic : critic.startedAt >= wantCritic
}

async function readCritic(file: string): Promise<Critic | null> {
  const value = await readJson(file)
  const address = field(value, 'address')
  if (typeof address !== 'string' || !address.startsWith('orca_session_id:')) {
    return null
  }
  const served = field(value, 'served')
  const agent = field(value, 'agent')
  const startedAt = field(value, 'startedAt')
  return {
    address,
    agent: typeof agent === 'string' ? agent : '',
    startedAt: typeof startedAt === 'string' ? startedAt : '',
    ...(typeof served === 'string' && served ? { served } : {})
  }
}

/**
 * The figures of `project` whose record asks for an art director that is not there yet: a fresh
 * ask, no critic file for it, and no failure the host already wrote for the same ask.
 */
export async function scanWantedCritics(
  project: string,
  now: number = Date.now()
): Promise<WantedCritic[]> {
  const wanting: WantedCritic[] = []
  for (const folder of await figureFoldersOf(project)) {
    const careful = path.join(project, folder, '.careful')
    const entries = await readdir(careful).catch((): string[] => [])
    for (const name of entries) {
      const slug = name.slice(0, -'.json'.length)
      if (
        !name.endsWith('.json') ||
        slug.endsWith('.critic') ||
        slug.endsWith('.critic-error') ||
        !isFigureSlug(slug)
      ) {
        continue
      }
      const record = await readJson(path.join(careful, name))
      const wantCritic = field(record, 'wantCritic')
      if (typeof wantCritic !== 'string' || !wantCritic) {
        continue
      }
      const askedAt = Date.parse(wantCritic)
      if (!Number.isFinite(askedAt) || now - askedAt > WANTED_CRITIC_FRESH_MS) {
        continue
      }
      if (
        criticAnswersWant(await readCritic(path.join(careful, `${slug}.critic.json`)), wantCritic)
      ) {
        continue
      }
      const failure = await readJson(path.join(careful, `${slug}.critic-error.json`))
      if (field(failure, 'wantCritic') === wantCritic) {
        continue
      }
      const askedBy = field(record, 'wantCriticBy')
      wanting.push({
        folder,
        slug,
        wantCritic,
        askedBy: isAgentSessionId(askedBy) ? askedBy : null
      })
    }
  }
  return wanting
}

async function writeCarefulFile(
  root: ResearchProjectRoot,
  folder: string,
  name: string,
  text: string
): Promise<void> {
  // Why authorized: `.careful` is a folder an agent can replace with a link out of the project.
  const file = await resolveResearchWorkspacePath(root, `${folder}/.careful/${name}`)
  await mkdir(path.dirname(file), { recursive: true })
  const ignore = path.join(path.dirname(file), '.gitignore')
  if (!(await stat(ignore).catch(() => null))) {
    await writeFile(ignore, '*\n', { flag: 'wx' }).catch(() => undefined)
  }
  const temp = `${file}.${String(process.pid)}.tmp`
  await writeFile(temp, text)
  await rename(temp, file)
}

/** Writes the art director's address where `figures careful --review` reads it. */
export async function writeCriticAddress(
  root: ResearchProjectRoot,
  want: WantedCritic,
  critic: { sessionId: string; agent: string; startedAt: string }
): Promise<void> {
  const body: Critic = {
    address: `orca_session_id:${critic.sessionId}`,
    agent: critic.agent,
    startedAt: critic.startedAt,
    served: want.wantCritic
  }
  await writeCarefulFile(
    root,
    want.folder,
    `${want.slug}.critic.json`,
    `${JSON.stringify(body, null, 2)}\n`
  )
  await clearCriticFailure(root, want)
}

/** Tells `figures careful --review` why no art director started, so the agent is not left waiting. */
export async function writeCriticFailure(
  root: ResearchProjectRoot,
  want: WantedCritic,
  failure: { message: string; at: string }
): Promise<void> {
  await writeCarefulFile(
    root,
    want.folder,
    `${want.slug}.critic-error.json`,
    `${JSON.stringify({ wantCritic: want.wantCritic, message: failure.message, at: failure.at }, null, 2)}\n`
  )
}

async function clearCriticFailure(root: ResearchProjectRoot, want: WantedCritic): Promise<void> {
  const file = await resolveResearchWorkspacePath(
    root,
    `${want.folder}/.careful/${want.slug}.critic-error.json`
  ).catch(() => null)
  if (file) {
    await rm(file, { force: true }).catch(() => undefined)
  }
}
