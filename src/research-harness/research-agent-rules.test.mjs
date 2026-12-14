import assert from 'node:assert/strict'
import test from 'node:test'
import {
  commandSegment,
  evaluateRules,
  globToRegExp,
  ruleMatches,
  ruleNotice,
  shippedAgentRules,
  unregisteredLaunches,
  validateAgentRules
} from './research-agent-rules.mjs'

const rule = (overrides = {}) => ({
  id: 'sample-rule',
  when: 'run',
  match: { command: 'rm -rf' },
  level: 'warn',
  message: 'Do not.',
  fix: 'Do this: {command}',
  ...overrides
})

test('globs: ** crosses folders, * stays in one, braces alternate, \\ counts as /', () => {
  const tex = globToRegExp('**/*.tex')
  assert.ok(tex.test('/p/paper/main.tex'))
  assert.ok(tex.test('main.tex'))
  assert.ok(!tex.test('/p/paper/main.text'))
  const sealed = globToRegExp('**/{sealed,.sealed,.aster/evaluator}/**')
  assert.ok(sealed.test('/p/sealed/a.json'))
  assert.ok(sealed.test('/p/data/.sealed/x/y'))
  assert.ok(sealed.test('/p/.aster/evaluator/score.py'))
  assert.ok(!sealed.test('/p/unsealed/a.json'))
  assert.ok(!sealed.test('/p/sealed.md'))
  assert.ok(globToRegExp('a/?.txt').test('a/b.txt'))
  assert.ok(!globToRegExp('a/*.txt').test('a/b/c.txt'))
  assert.throws(() => globToRegExp('{a,b'), /Unbalanced/u)
})

test('a rule matches only the event kind it is for, and every field it names', () => {
  const run = rule()
  assert.ok(ruleMatches(run, { when: 'run', command: 'sudo rm -rf /tmp/x' }))
  assert.ok(!ruleMatches(run, { when: 'write', command: 'rm -rf' }))
  assert.ok(!ruleMatches(run, { when: 'run' }))
  const write = rule({ when: 'write', match: { path: '**/*.tex', content: '\\d\\.\\d' } })
  assert.ok(ruleMatches(write, { when: 'write', path: 'C:\\p\\main.tex', content: 'got 0.5' }))
  assert.ok(!ruleMatches(write, { when: 'write', path: '/p/main.tex', content: 'got 5' }))
  assert.ok(!ruleMatches(write, { when: 'write', path: '/p/main.tex' }))
  const tool = rule({ when: 'tool', match: { tool: 'Stop' } })
  assert.ok(ruleMatches(tool, { when: 'tool', tool: 'Stop' }))
  assert.ok(!ruleMatches(tool, { when: 'tool', tool: 'StopTask' }))
  assert.ok(!ruleMatches(rule({ match: {} }), { when: 'run', command: 'anything' }))
})

test('rules that match come back strongest first and minLevel drops the weaker', () => {
  const rules = [
    rule({ id: 'a', level: 'shadow' }),
    rule({ id: 'b', level: 'deny' }),
    rule({ id: 'c', level: 'warn' })
  ]
  const event = { when: 'run', command: 'rm -rf x' }
  assert.deepEqual(
    evaluateRules(rules, event).map((item) => item.id),
    ['b', 'c', 'a']
  )
  assert.deepEqual(
    evaluateRules(rules, event, { minLevel: 'warn' }).map((item) => item.id),
    ['b', 'c']
  )
})

test('commandSegment picks the simple command around a position and makes assignments runnable', () => {
  const line = 'cd /w && nohup python train.py --lr 3e-4 > out.log 2>&1 &'
  assert.equal(
    commandSegment(line, line.indexOf('python')),
    'nohup python train.py --lr 3e-4 > out.log 2>&1'
  )
  assert.equal(
    commandSegment('CUDA_VISIBLE_DEVICES=0 python train.py; echo done', 30),
    'env CUDA_VISIBLE_DEVICES=0 python train.py'
  )
  assert.equal(commandSegment('echo "a; b" && python eval.py | tee log', 20), 'python eval.py')
  assert.equal(commandSegment('python eval.py # why', 3), 'python eval.py')
})

test('a notice names the rule, its level, and the fix with the matched launch filled in', () => {
  const [launch] = shippedAgentRules()
  const event = {
    when: 'run',
    command: 'cd /w && CUDA_VISIBLE_DEVICES=1 python train.py --lr 1e-3'
  }
  assert.ok(ruleMatches(launch, event))
  const notice = ruleNotice(launch, event)
  assert.match(notice, /^Rule launch-outside-run-exec \(warn\): /u)
  assert.match(
    notice,
    /run exec --preflight --experiment <slug> --name "<what varies>" -- env CUDA_VISIBLE_DEVICES=1 python train\.py --lr 1e-3\n/u
  )
  assert.doesNotMatch(notice, /\{command\}/u)
  const write = shippedAgentRules().find((item) => item.id === 'manuscript-number-without-claim')
  assert.match(
    ruleNotice(write, { when: 'write', path: '/p/main.tex' }),
    /claim add .* --file \/p\/main\.tex/u
  )
})

test('validation names each problem of a rules list', () => {
  assert.deepEqual(validateAgentRules(shippedAgentRules()), [])
  assert.deepEqual(validateAgentRules([]), ['Rules must be a nonempty array'])
  const issues = validateAgentRules([
    rule(),
    rule(),
    rule({ id: 'Bad Id' }),
    rule({ id: 'no-fix', fix: '' }),
    rule({ id: 'bad-level', level: 'block' }),
    rule({ id: 'bad-when', when: 'edit' }),
    rule({ id: 'no-path', when: 'write', match: { content: 'x' } }),
    rule({ id: 'bad-regex', match: { command: '(' } }),
    rule({ id: 'bad-glob', when: 'write', match: { path: '{a' } }),
    rule({ id: 'unknown-field', match: { command: 'x', pattern: 'y' } }),
    rule({ id: 'bad-check', when: 'tool', match: { tool: 'Stop' }, check: 'made-up' })
  ])
  const text = issues.join('\n')
  assert.match(text, /sample-rule: duplicate id/u)
  assert.match(text, /Bad Id: id must be/u)
  assert.match(text, /no-fix: fix must be a nonempty string/u)
  assert.match(text, /bad-level: level must be/u)
  assert.match(text, /bad-when: when must be/u)
  assert.match(text, /no-path: a write rule needs match\.path/u)
  assert.match(text, /bad-regex: a match pattern does not compile/u)
  assert.match(text, /bad-glob: a match pattern does not compile/u)
  assert.match(text, /unknown-field: unknown match field pattern/u)
  assert.match(text, /bad-check: check must be/u)
})

test('launches no Run accounts for are what is left, oldest launch first', () => {
  const launches = [
    { at: '2026-12-14T10:05:00Z', command: 'python b.py' },
    { at: '2026-12-14T10:00:00Z', command: 'python a.py' },
    { at: '2026-12-14T10:10:00Z', command: 'python c.py' }
  ]
  assert.deepEqual(
    unregisteredLaunches(launches, []).map((item) => item.command),
    ['python a.py', 'python b.py', 'python c.py']
  )
  assert.deepEqual(
    unregisteredLaunches(launches, [{ createdAt: 'x' }]).map((item) => item.command),
    ['python b.py', 'python c.py']
  )
  assert.deepEqual(unregisteredLaunches(launches, [{}, {}, {}, {}]), [])
  assert.deepEqual(unregisteredLaunches([], [{}]), [])
})

test('the shipped rules are the five the contract asks for, the evidence-words warnings (manuscript and closing reply), the hosts.json pair and the graph scope guard, with sealed and hosts.json writes denied', () => {
  const rules = shippedAgentRules()
  assert.deepEqual(
    rules.map((item) => [item.id, item.when, item.level]),
    [
      ['launch-outside-run-exec', 'run', 'warn'],
      ['manuscript-number-without-claim', 'write', 'warn'],
      ['unverified-result-words', 'write', 'warn'],
      ['unverified-result-words-reply', 'tool', 'warn'],
      ['sealed-folder-write', 'write', 'deny'],
      ['sealed-folder-shell-write', 'run', 'deny'],
      ['hosts-file-write', 'write', 'deny'],
      ['hosts-file-shell-write', 'run', 'deny'],
      ['graph-node-write-scope', 'tool', 'deny'],
      ['stop-with-unregistered-run', 'tool', 'warn']
    ]
  )
  assert.equal(rules.at(-1).check, 'unregistered-run')
  // A rule with a runtime check never matches in the harness backstop, which sees only run and write.
  assert.equal(rules.at(-2).check, 'graph-node-scope')
})
