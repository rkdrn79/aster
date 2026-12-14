import { agentIdentityFromEnvironment } from './research-agent-identity.mjs'
import { integerOption } from './research-cli-arguments.mjs'
import { HarnessError } from './research-harness-error.mjs'
import { MEMORY_DECISION_REASONS, MEMORY_TYPES, scopeLabel } from './research-memory-model.mjs'
import { RECALL_BUDGET_TOKENS, recallMemory } from './research-memory-recall.mjs'
import {
  decideMemory,
  editMemory,
  listMemory,
  proposeMemory,
  retireMemory,
  showMemory,
  sweepMemory
} from './research-memory-store.mjs'

// Why: approving belongs to the person. A shell an agent tool runs may act only on their word, which
// is written into the record so they can see what the agent relied on.
function personOrTheirWord(options, action) {
  const agent = agentIdentityFromEnvironment()
  if (!agent?.provider && !agent?.sessionId) {
    return { userWords: null }
  }
  const words = options['--user-said']?.trim()
  if (!words || words.length > 400) {
    throw new HarnessError(
      'not_allowed',
      `Only the person ${action} memory. A card in Aster asks them. If they told you to, run this again with --user-said "<their words>" (at most 400 characters).`
    )
  }
  return { userWords: words }
}

function decision(name, decisionValue, needsReason) {
  return {
    spec: {
      values: ['--id', '--reason', '--note', '--user-said'],
      required: needsReason ? ['--id', '--reason'] : ['--id']
    },
    run: ({ project, options }) =>
      decideMemory(project, {
        id: options['--id'],
        decision: decisionValue,
        reason: options['--reason'] ?? null,
        note: options['--note'] ?? null,
        by: 'user',
        ...personOrTheirWord(options, name)
      })
  }
}

export const commands = {
  'memory propose': {
    spec: {
      values: ['--type', '--summary', '--scope', '--source', '--replaces'],
      repeatable: ['--tag'],
      required: ['--type', '--summary']
    },
    run: ({ project, options }) =>
      proposeMemory(project, {
        type: options['--type'],
        summary: options['--summary'],
        tags: options['--tag'],
        scope: options['--scope'],
        source: options['--source'],
        replaces: options['--replaces']
      })
  },
  'memory approve': decision('approves', 'approved', false),
  'memory reject': decision('rejects', 'rejected', true),
  'memory defer': decision('defers', 'deferred', true),
  'memory list': {
    spec: { values: ['--state', '--type'] },
    run: ({ project, options }) =>
      listMemory(project, {
        view: options['--state'] ?? 'current',
        type: options['--type'] ?? null
      })
  },
  'memory show': {
    spec: { values: ['--id'], required: ['--id'] },
    run: ({ project, options }) => showMemory(project, options['--id'])
  },
  'memory recall': {
    spec: {
      values: ['--budget', '--query', '--experiment', '--limit'],
      repeatable: ['--exclude'],
      booleans: ['--strong']
    },
    run: ({ project, options }) =>
      recallMemory(project, {
        budget: integerOption(options, '--budget') ?? RECALL_BUDGET_TOKENS,
        query: options['--query'] ?? '',
        activeExperiments: options['--experiment'] ? [options['--experiment']] : null,
        strong: Boolean(options['--strong']),
        limit: integerOption(options, '--limit') ?? null,
        exclude: options['--exclude'] ?? []
      })
  },
  'memory edit': {
    spec: {
      values: ['--id', '--summary', '--user-said'],
      repeatable: ['--tag'],
      booleans: ['--pin', '--unpin', '--keep'],
      required: ['--id']
    },
    run: ({ project, options }) => {
      if (options['--pin'] && options['--unpin']) {
        throw new HarnessError('usage', 'Pass --pin or --unpin, not both')
      }
      personOrTheirWord(options, 'edits')
      return editMemory(project, {
        id: options['--id'],
        summary: options['--summary'],
        tags: options['--tag'],
        pinned: options['--pin'] ? true : options['--unpin'] ? false : undefined,
        keep: Boolean(options['--keep'])
      })
    }
  },
  'memory retire': {
    spec: { values: ['--id', '--reason', '--user-said'], required: ['--id'] },
    run: ({ project, options }) => {
      personOrTheirWord(options, 'retires')
      return retireMemory(project, {
        id: options['--id'],
        reason: options['--reason'] ?? 'operator_request'
      })
    }
  },
  'memory sweep': { spec: {}, run: ({ project }) => sweepMemory(project) }
}

function line(record) {
  const flags = record.flags?.length ? ` [${record.flags.join(', ')}]` : ''
  const life = record.lifecycle && record.lifecycle !== 'fresh' ? ` (${record.lifecycle})` : ''
  return `${record.id}  ${record.state}${life}  ${record.type}  ${scopeLabel(record.scope)}${record.pinned ? '  pinned' : ''}${flags}\n    ${record.summary}`
}

function recallText(pack) {
  const lines = pack.lines.length ? [...pack.lines] : ['Nothing approved to recall.']
  if (pack.omittedLine) {
    lines.push(pack.omittedLine)
  }
  lines.push(`(${pack.items.length} shown, about ${pack.tokens} of ${pack.budget} tokens)`)
  return lines.join('\n')
}

export const textOutput = {
  'memory propose': ({ record, outcome, superseded }) =>
    outcome === 'pending'
      ? `Proposed ${record.id} (${record.type}) for the person's review. A card in Aster asks them; do not approve it yourself.${
          record.flags.includes('run_not_verified')
            ? ' Its Run is not verified yet, so the card says so.'
            : ''
        }`
      : `Remembered ${record.id} (${record.type}, short-lived: stale after 14 days, archived after 30)${
          superseded ? `; ${superseded} moved to history` : ''
        }.`,
  'memory approve': ({ record, superseded }) =>
    `Approved ${record.id}${superseded ? `; ${superseded} moved to history` : ''}.`,
  'memory reject': ({ record }) =>
    `Rejected ${record.id} (${record.decision.reason}); kept in history.`,
  'memory defer': ({ record }) => `Deferred ${record.id} (${record.decision.reason}).`,
  'memory list': ({ records, counts }) =>
    records.length
      ? [
          ...records.map(line),
          `(${counts.pending} pending, ${counts.deferred} deferred, ${counts.approved} approved, ${counts.history} in history)`
        ].join('\n')
      : 'No memory records in this view.',
  'memory show': ({ record, location, revisions }) =>
    [
      line(record),
      `    in ${location} · revision ${record.revision} · source ${record.source.kind}:${record.source.ref}${
        record.replaces ? ` · replaces ${record.replaces}` : ''
      }${record.supersededBy ? ` · replaced by ${record.supersededBy}` : ''}`,
      ...(record.decision
        ? [
            `    ${record.decision.decision} by ${record.decision.by}${record.decision.reason ? ` (${record.decision.reason})` : ''}`
          ]
        : []),
      ...(record.retired
        ? [`    left the active set: ${record.retired.reason} at ${record.retired.at}`]
        : []),
      ...revisions.map((revision) => `    revision ${revision.revision}: ${revision.summary}`)
    ].join('\n'),
  'memory recall': recallText,
  'memory edit': ({ record }) => `Updated ${record.id} (revision ${record.revision}).`,
  'memory retire': ({ record }) => `Retired ${record.id}; kept in history.`,
  'memory sweep': ({ archived, expiredCandidates, stale }) =>
    `${archived.length} short-lived record(s) archived, ${expiredCandidates.length} old candidate(s) expired, ${stale.length} stale.`
}

export const usage = `
Project memory (reviewed; .aster/memory/). Claims and decisions wait for the person;
lessons, dead ends, server facts and UNVERIFIED assumptions are remembered at once when safe
  memory propose --type ${MEMORY_TYPES.join('|')} --summary TEXT
                 [--scope project|experiment:SLUG|run:EXPERIMENT/RUN|server:NAME] [--tag T]...
                 [--source run:EXPERIMENT/RUN|claim:ID|chat:ID|person:NAME] [--replaces ID]
                                         One fact in at most 280 characters. Refused: secrets, logs,
                                         transcripts, relative time (yesterday), progress notes,
                                         instructions, duplicates. A claim cites its Run or claim
  memory approve --id ID [--user-said TEXT]
  memory reject  --id ID --reason ${MEMORY_DECISION_REASONS.join('|')} [--note TEXT] [--user-said TEXT]
  memory defer   --id ID --reason CODE [--note TEXT] [--user-said TEXT]
                                         The person decides. An agent passes --user-said with their words
  memory list [--state current|pending|deferred|approved|rejected|history|all] [--type TYPE]
  memory show --id ID                    One record and its earlier revisions
  memory recall [--budget N] [--query TEXT] [--experiment SLUG] [--strong] [--limit N] [--exclude ID]...
                                         Pinned, then the active Experiment, then relevance; about
                                         900 tokens; what does not fit is listed as omitted
  memory edit --id ID [--summary TEXT] [--tag T]... [--pin|--unpin] [--keep] [--user-said TEXT]
  memory retire --id ID [--reason CODE] [--user-said TEXT]
  memory sweep                           Short records stale after 14 days, archived after 30
`
