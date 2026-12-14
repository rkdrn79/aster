import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'
import { MODEL_WORK_CATEGORIES } from '../../shared/model-work-categories'

export const RESEARCH_MODEL_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['research', 'model', 'resolve'],
    summary: 'Which model a kind of work gets, and what comes next when the provider refuses it',
    usage: `${CLI_NAME} research model resolve --category <category> --provider <claude|codex|gemini> [--attempt <n>] [--effort <level>] [--project <path>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'category', 'provider', 'attempt', 'effort', 'project'],
    notes: [
      `Categories: ${MODEL_WORK_CATEGORIES.join(', ')}.`,
      'Attempt 0 is the first choice; 1 is the next chain entry, and so on. Aster moves workers down the chain itself when a provider refuses a model.',
      'Chains come from Settings, Model by work, then the project file .aster/routing/model-chains.json, which replaces them per category and provider. An unusable project file is ignored and reported.',
      'An effort you pass beats the chain entry; one the model does not take is moved to the nearest it does take, and the answer says so.',
      'Exits 1 when the chain is used up. --json prints model, effort, fallbackOf and basisDigest.'
    ],
    examples: [
      `${CLI_NAME} research model resolve --category review-cross --provider codex --json`,
      `${CLI_NAME} research model resolve --category writing --provider claude --attempt 1`
    ]
  },
  {
    path: ['research', 'model', 'log'],
    summary: 'The model routes Aster logged for this project: what ran, and why it moved',
    usage: `${CLI_NAME} research model log [--project <path>] [--limit <n>] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'project', 'limit']
  }
]
