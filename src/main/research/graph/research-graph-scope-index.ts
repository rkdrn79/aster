import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-environment'
import {
  RESEARCH_GRAPH_SCOPE_SCHEMA,
  RESEARCH_GRAPH_SCOPES_SEGMENTS,
  researchGraphScopeFileName,
  type ResearchGraphScopeFile
} from '../../../shared/research/research-graph-scope-file'
import { getCanonicalUserDataPath } from '../../persistence/loading-store/user-data-path'

// Why the app environment's path: it is the `ORCA_USER_DATA_PATH` a worker's child env carries,
// which is where the hook looks.
function scopesDirectory(): string {
  const root = hasAppEnvironment()
    ? getAppEnvironment().getPath('userData')
    : getCanonicalUserDataPath()
  return path.join(root, ...RESEARCH_GRAPH_SCOPES_SEGMENTS)
}

export async function setResearchGraphScope(
  sessionId: string,
  scope: Omit<ResearchGraphScopeFile, 'schema'>
): Promise<void> {
  const directory = scopesDirectory()
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const file: ResearchGraphScopeFile = { schema: RESEARCH_GRAPH_SCOPE_SCHEMA, ...scope }
  await writeFile(
    path.join(directory, researchGraphScopeFileName(sessionId)),
    `${JSON.stringify(file)}\n`,
    {
      mode: 0o600
    }
  )
}

export async function clearResearchGraphScope(sessionId: string): Promise<void> {
  await rm(path.join(scopesDirectory(), researchGraphScopeFileName(sessionId)), { force: true })
}
