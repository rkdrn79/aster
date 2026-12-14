import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'

/**
 * The calls `run exec --on <server>` and `run cancel` (the research harness) make to reach the
 * orcad or desktop that carries a Run to another server. Agents use those commands; these are
 * their plumbing, so they stay out of the command list.
 */
export const RESEARCH_REMOTE_RUN_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'remote-run', 'plan'],
    hidden: true,
    summary: 'Ask the desktop where a Run could go and what is true on that server',
    usage: `${CLI_NAME} research remote-run plan --request-file <path> [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'request-file'],
    notes: [
      'The request file is the JSON `run exec --on` wrote. Changes nothing on any server.',
      'From a server, the request goes to the Aster desktop attached to it; with none attached, the answer says so.'
    ]
  },
  {
    path: ['research', 'remote-run', 'launch'],
    hidden: true,
    summary: 'Have the desktop carry a Run to another server and start it there',
    usage: `${CLI_NAME} research remote-run launch --request-file <path> [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'request-file'],
    notes: [
      'Accepted once the plan and the approval allow it; the code is then carried over in the background and the Run record in the home project says each step.'
    ]
  },
  {
    path: ['research', 'remote-run', 'cancel'],
    hidden: true,
    summary: 'Stop a Run that was sent to another server',
    usage: `${CLI_NAME} research remote-run cancel --request-file <path> [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'request-file'],
    notes: [
      'The request file is the JSON `run cancel` wrote: the home project, the Experiment and the Run. The server is told to stop the job or process; the Run ends as cancelled once it has.'
    ]
  }
]
