import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  MAX_CHAIN_ENTRIES,
  MODEL_WORK_CATEGORIES,
  MODEL_WORK_PROVIDERS,
  chainFor,
  defaultChain,
  effortFor,
  normalizeChain,
  normalizeChainTable,
  pickReviewProvider,
  resolveModelRoute,
  supportedEfforts,
  validateChainsDocument
} from './research-model-chains.mjs'
import {
  appendModelRoute,
  modelChainsPath,
  readModelRoutes,
  readProjectModelChains
} from './research-model-chains-file.mjs'

const cli = path.join(import.meta.dirname, 'cli.mjs')
const quietAgent = {
  ORCA_AGENT_SESSION_ID: '',
  ORCA_TERMINAL_HANDLE: '',
  ORCA_PANE_KEY: '',
  ORCA_AGENT_PANE: '',
  CLAUDECODE: '',
  CLAUDE_CODE_ENTRYPOINT: '',
  CLAUDE_CODE_SESSION_ID: '',
  CODEX_THREAD_ID: '',
  CODEX_SANDBOX: '',
  AI_AGENT: ''
}

async function project() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'aster-model-chains-'))
  execFileSync(process.execPath, [cli, 'init', '--project', root, '--json'], {
    env: { ...process.env, ...quietAgent }
  })
  return root
}

async function writeChains(root, document) {
  const target = modelChainsPath(root)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, typeof document === 'string' ? document : JSON.stringify(document))
}

function run(root, args, stdin) {
  return spawnSync(process.execPath, [cli, ...args, '--project', root], {
    env: { ...process.env, ...quietAgent },
    encoding: 'utf8',
    input: stdin
  })
}

test('every category has a default chain for every provider, with distinct models', () => {
  for (const category of MODEL_WORK_CATEGORIES) {
    for (const provider of MODEL_WORK_PROVIDERS) {
      const chain = defaultChain(category, provider)
      assert.ok(chain.length >= 2, `${category}/${provider}`)
      assert.equal(new Set(chain.map((entry) => entry.model)).size, chain.length)
    }
  }
})

test('writing and review take the strongest model, quick edits and synthesis the fast one', () => {
  assert.equal(defaultChain('writing', 'claude')[0].model, 'fable')
  assert.equal(defaultChain('review-claims', 'codex')[0].model, 'gpt-5.6-sol')
  assert.equal(defaultChain('experiment-design', 'claude')[0].model, 'fable')
  assert.equal(defaultChain('quick-edit', 'claude')[0].model, 'haiku')
  assert.equal(defaultChain('synthesize', 'codex')[0].model, 'gpt-5.6-luna')
})

test('a model with no effort control gets no effort in a default chain', () => {
  assert.deepEqual(defaultChain('quick-edit', 'claude')[0], { model: 'haiku' })
  assert.equal(defaultChain('quick-edit', 'claude')[1].effort, 'low')
})

test('chains are deduped by model and cut at eight entries', () => {
  const { chain } = normalizeChain([
    { model: 'opus', effort: 'high' },
    { model: 'opus', effort: 'low' },
    'sonnet',
    ...Array.from({ length: 12 }, (_, index) => ({ model: `m-${String(index)}` }))
  ])
  assert.equal(chain.length, MAX_CHAIN_ENTRIES)
  assert.deepEqual(chain.slice(0, 2), [{ model: 'opus', effort: 'high' }, { model: 'sonnet' }])
})

test('a project entry replaces the user chain, which replaces the default', () => {
  const userChains = { writing: { claude: [{ model: 'sonnet' }], codex: [{ model: 'gpt-5.5' }] } }
  const projectChains = { writing: { claude: [{ model: 'opus', effort: 'max' }] } }
  assert.deepEqual(
    chainFor({ category: 'writing', provider: 'claude', userChains, projectChains }),
    {
      chain: [{ model: 'opus', effort: 'max' }],
      source: 'project'
    }
  )
  assert.equal(
    chainFor({ category: 'writing', provider: 'codex', userChains, projectChains }).source,
    'user'
  )
  assert.equal(
    chainFor({ category: 'analysis', provider: 'codex', userChains, projectChains }).source,
    'default'
  )
})

test('effort: requested beats the chain entry, which beats none', () => {
  const chains = { writing: { claude: [{ model: 'opus', effort: 'medium' }] } }
  const route = (effort) =>
    resolveModelRoute({ category: 'writing', provider: 'claude', effort, userChains: chains })
  assert.equal(route('max').effort, 'max')
  assert.equal(route('max').effortSource, 'requested')
  assert.equal(route(undefined).effort, 'medium')
  assert.equal(route(undefined).effortSource, 'chain')
  const bare = resolveModelRoute({
    category: 'writing',
    provider: 'claude',
    userChains: { writing: { claude: [{ model: 'opus' }] } }
  })
  assert.equal(bare.effort, null)
  assert.equal(bare.effortSource, 'none')
})

test('an unsupported effort moves to the model floor or ceiling and says so', () => {
  assert.deepEqual(effortFor({ model: 'opus', requested: 'minimal' }), {
    effort: 'low',
    source: 'requested',
    change: { from: 'minimal', to: 'low', kind: 'floor', reason: 'opus starts at low' }
  })
  assert.equal(effortFor({ model: 'gpt-5.5', requested: 'max' }).change.kind, 'ceiling')
  assert.equal(effortFor({ model: 'gpt-5.5', requested: 'max' }).effort, 'xhigh')
  assert.equal(effortFor({ model: 'haiku', chainEffort: 'high' }).change.kind, 'dropped')
  assert.equal(effortFor({ model: 'haiku', chainEffort: 'high' }).effort, null)
  assert.equal(effortFor({ model: 'opus', requested: 'high' }).change, null)
})

test('an unknown model is not adjudicated: its effort passes through', () => {
  assert.equal(supportedEfforts('some-new-model'), null)
  assert.deepEqual(effortFor({ model: 'some-new-model', requested: 'turbo' }), {
    effort: 'turbo',
    source: 'requested',
    change: null
  })
  assert.deepEqual(supportedEfforts('claude-opus-5-5'), supportedEfforts('opus'))
  assert.deepEqual(supportedEfforts('opus[1m]'), supportedEfforts('opus'))
})

test('attempts walk the chain, name what they replace, and end when it runs out', () => {
  const userChains = { writing: { claude: [{ model: 'fable' }, { model: 'opus' }] } }
  const attempts = [0, 1, 2].map((attempt) =>
    resolveModelRoute({ category: 'writing', provider: 'claude', attempt, userChains })
  )
  assert.deepEqual(
    attempts.map((route) => [route.model, route.fallbackOf, route.exhausted]),
    [
      ['fable', null, false],
      ['opus', 'fable', false],
      [null, 'opus', true]
    ]
  )
})

test('an invalid chains document is refused whole', () => {
  assert.equal(validateChainsDocument({ schema: 'aster_model_chains/v1', categories: {} }).ok, true)
  for (const document of [
    null,
    [],
    { categories: {} },
    { schema: 'aster_model_chains/v1', categories: { dreaming: { claude: [{ model: 'opus' }] } } },
    { schema: 'aster_model_chains/v1', categories: { writing: { llama: [{ model: 'opus' }] } } },
    { schema: 'aster_model_chains/v1', categories: { writing: { claude: [{ model: '' }] } } },
    { schema: 'aster_model_chains/v1', categories: { writing: { claude: 'opus' } } }
  ]) {
    assert.equal(validateChainsDocument(document).ok, false, JSON.stringify(document))
  }
})

test('settings chains are read leniently: bad entries drop, good ones stay', () => {
  const { categories, problems } = normalizeChainTable({
    writing: { claude: [{ model: 'opus' }, { nope: 1 }] },
    dreaming: { claude: [{ model: 'opus' }] }
  })
  assert.deepEqual(categories, { writing: { claude: [{ model: 'opus' }] } })
  assert.equal(problems.length, 2)
})

test('the project file is read from the layout and an invalid one is ignored and reported', async () => {
  const root = await project()
  assert.equal((await readProjectModelChains(root)).report.status, 'absent')
  await writeChains(root, {
    schema: 'aster_model_chains/v1',
    categories: { review: { claude: [{ model: 'opus' }] } }
  })
  const invalid = await readProjectModelChains(root)
  assert.equal(invalid.report.status, 'invalid')
  assert.deepEqual(invalid.chains, {})
  assert.equal(invalid.report.path, '.aster/routing/model-chains.json')
  await writeChains(root, '{ not json')
  assert.match((await readProjectModelChains(root)).report.problems[0], /not valid JSON/u)
})

test('model resolve prints the route as JSON and exits 1 when the chain is used up', async () => {
  const root = await project()
  await writeChains(root, {
    schema: 'aster_model_chains/v1',
    categories: { writing: { claude: [{ model: 'opus', effort: 'minimal' }, { model: 'sonnet' }] } }
  })
  const first = run(root, [
    'model',
    'resolve',
    '--category',
    'writing',
    '--provider',
    'claude',
    '--json'
  ])
  assert.equal(first.status, 0, first.stderr)
  const body = JSON.parse(first.stdout)
  assert.equal(body.ok, true)
  assert.equal(body.model, 'opus')
  assert.equal(body.effort, 'low')
  assert.equal(body.effortChange.kind, 'floor')
  assert.equal(body.source, 'project')
  assert.equal(body.fallbackOf, null)
  assert.match(body.basisDigest, /^[0-9a-f]{12}$/u)

  const second = JSON.parse(
    run(root, [
      'model',
      'resolve',
      '--category',
      'writing',
      '--provider',
      'claude',
      '--attempt',
      '1',
      '--json'
    ]).stdout
  )
  assert.equal(second.model, 'sonnet')
  assert.equal(second.fallbackOf, 'opus')
  assert.equal(second.basisDigest, body.basisDigest)

  const done = run(root, [
    'model',
    'resolve',
    '--category',
    'writing',
    '--provider',
    'claude',
    '--attempt',
    '2',
    '--json'
  ])
  assert.equal(done.status, 1)
  assert.equal(JSON.parse(done.stdout).exhausted, true)
})

test('model resolve takes the person chains on stdin, and the project file wins per category', async () => {
  const root = await project()
  const chains = JSON.stringify({
    categories: {
      writing: { claude: [{ model: 'sonnet' }] },
      analysis: { claude: [{ model: 'haiku' }] }
    }
  })
  await writeChains(root, {
    schema: 'aster_model_chains/v1',
    categories: { writing: { claude: [{ model: 'opus' }] } }
  })
  const pick = (category) =>
    JSON.parse(
      run(
        root,
        [
          'model',
          'resolve',
          '--category',
          category,
          '--provider',
          'claude',
          '--user-chains',
          '-',
          '--json'
        ],
        chains
      ).stdout
    )
  assert.equal(pick('writing').model, 'opus')
  assert.equal(pick('analysis').model, 'haiku')
  assert.equal(pick('analysis').source, 'user')
})

test('model resolve refuses an unknown category and provider', async () => {
  const root = await project()
  const bad = run(root, [
    'model',
    'resolve',
    '--category',
    'dreaming',
    '--provider',
    'claude',
    '--json'
  ])
  assert.equal(bad.status, 1)
  assert.equal(JSON.parse(bad.stdout).error.code, 'invalid_argument')
  const worse = run(root, [
    'model',
    'resolve',
    '--category',
    'writing',
    '--provider',
    'llama',
    '--json'
  ])
  assert.equal(worse.status, 1)
})

test('routes are logged append-only in the local state folder', async () => {
  const root = await project()
  await appendModelRoute(root, {
    category: 'figures',
    provider: 'claude',
    chosen: 'fable',
    attempt: 0,
    reason: 'launch'
  })
  await appendModelRoute(root, {
    category: 'figures',
    provider: 'claude',
    chosen: 'opus',
    attempt: 1,
    reason: 'model_not_found',
    fallbackOf: 'fable'
  })
  assert.equal(await appendModelRoute(root, { category: 'nope', provider: 'claude' }), null)
  const rows = await readModelRoutes(root)
  assert.deepEqual(
    rows.map((row) => [row.chosen, row.attempt, row.reason]),
    [
      ['fable', 0, 'launch'],
      ['opus', 1, 'model_not_found']
    ]
  )
  const log = await readFile(path.join(root, '.aster', 'local', 'model-routes.jsonl'), 'utf8')
  assert.equal(log.trim().split('\n').length, 2)
})

test('a reviewer uses another provider when one is available', () => {
  assert.deepEqual(pickReviewProvider('claude', ['claude', 'codex']), {
    provider: 'codex',
    differsFromAuthor: true
  })
  assert.deepEqual(pickReviewProvider('claude', ['claude']), {
    provider: 'claude',
    differsFromAuthor: false
  })
  assert.deepEqual(pickReviewProvider('claude', []), { provider: null, differsFromAuthor: false })
})
