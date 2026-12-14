import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import { researchHarnessBridge } from './use-research-harness-experiment'

// Why a command, not a path: a server's agents run the harness shipped with that server's Aster.
const HOST_HARNESS_CLI = '$(aster research harness-path)'

/**
 * The harness CLI an agent of this project runs: this app's copy for a project here, and on a
 * server the one its own `aster` names, as a shell substitution inside the quoted path.
 */
export async function projectHarnessCli(hostId: string): Promise<string> {
  if (hostId !== LOCAL_EXECUTION_HOST_ID) {
    return HOST_HARNESS_CLI
  }
  const location = researchHarnessBridge().location
  if (!location) {
    throw new Error('This window cannot reach the research harness. Reload Aster.')
  }
  return (await location()).cli
}
