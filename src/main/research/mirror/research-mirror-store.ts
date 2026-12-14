import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { getAppEnvironment } from '../../../shared/app-environment'
import {
  researchMirrorRecordSchema,
  type ResearchMirrorRecord
} from '../../../shared/research/research-mirror'
import { writeDurableSecureJsonFile } from '../../../shared/secure-file'

/**
 * The mirrors this runtime is an end of, in its own user data (never in a project, so an agent
 * editing project files cannot add one). The file holds the relay credential of each home end,
 * so it is written private to the user.
 */
export const RESEARCH_MIRRORS_FILE = 'research-mirrors.json'

const documentSchema = z
  .object({
    schemaVersion: z.literal(1),
    mirrors: z.array(researchMirrorRecordSchema).max(200)
  })
  .strict()
type MirrorDocument = z.infer<typeof documentSchema>

export type ResearchMirrorStore = {
  list(): Promise<ResearchMirrorRecord[]>
  /** Read-modify-write, one at a time in this process. */
  update(change: (mirrors: ResearchMirrorRecord[]) => ResearchMirrorRecord[]): Promise<void>
}

export function createResearchMirrorStore(
  path: () => string = () => join(getAppEnvironment().getPath('userData'), RESEARCH_MIRRORS_FILE)
): ResearchMirrorStore {
  let queue: Promise<unknown> = Promise.resolve()

  async function read(): Promise<MirrorDocument> {
    let text: string
    try {
      text = await readFile(path(), 'utf8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        return { schemaVersion: 1, mirrors: [] }
      }
      throw error
    }
    // Why throw, not empty: a file this build cannot read must refuse every mirror, not forget them.
    const parsed = documentSchema.safeParse(JSON.parse(text))
    if (!parsed.success) {
      throw new Error('The registered mirrors file is invalid or from a newer Aster.')
    }
    return parsed.data
  }

  return {
    list: async () => (await read()).mirrors,
    update: (change) => {
      const work = queue.then(async () => {
        const current = await read()
        const next: MirrorDocument = { schemaVersion: 1, mirrors: change(current.mirrors) }
        if (!writeDurableSecureJsonFile(path(), documentSchema.parse(next))) {
          console.warn('[research-mirror] the mirrors file could not be made private to this user')
        }
      })
      queue = work.catch(() => undefined)
      return work
    }
  }
}

let shared: ResearchMirrorStore | null = null

/** The runtime's own store; tests make their own with a path. */
export function researchMirrorStore(): ResearchMirrorStore {
  shared ??= createResearchMirrorStore()
  return shared
}
