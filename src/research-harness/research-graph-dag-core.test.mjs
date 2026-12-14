// Ported from oh-my-hermes `tests/test_dag_core.py` (commit 71ce2a0, MIT, copyright (c) 2026
// oh-my-hermes contributors). Its CallerTests pin OMH's own callers; the research graph's caller
// (`graph define`) is pinned in research-graph.test.mjs instead. See THIRD_PARTY_NOTICES.md.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import * as dagCore from './research-graph-dag-core.mjs'

const DIAMOND = { a: [], b: ['a'], c: ['a'], d: ['b', 'c'] }
const ids = (graph) => Object.keys(graph)

describe('edgeProblem', () => {
  test('unknown comes before self and order is kept', () => {
    assert.equal(dagCore.edgeProblem('b', ['a'], new Set(['a', 'b'])), null)
    assert.deepEqual(dagCore.edgeProblem('b', ['x', 'b'], new Set(['a', 'b'])), [
      dagCore.UNKNOWN_DEPENDENCY,
      'x'
    ])
    assert.deepEqual(dagCore.edgeProblem('b', ['b', 'x'], new Set(['a', 'b'])), [
      dagCore.SELF_DEPENDENCY,
      'b'
    ])
  })
})

describe('layers', () => {
  test('layers are longest paths in input order', () => {
    assert.deepEqual(dagCore.layers(ids(DIAMOND), DIAMOND), [['a'], ['b', 'c'], ['d']])
    // A node waiting on a deep chain lands below the deepest parent, not beside the shallow one.
    const chain = { a: [], b: ['a'], c: ['b'], x: ['a', 'c'] }
    assert.deepEqual(dagCore.layers(ids(chain), chain), [['a'], ['b'], ['c'], ['x']])
  })

  test('a cycle leaves its nodes and everything below unplaced', () => {
    const graph = { a: [], b: ['a', 'c'], c: ['b'], d: ['c'] }
    const [placed, stuck] = dagCore.layerOf(ids(graph), graph)
    assert.deepEqual([...placed], [['a', 0]])
    assert.deepEqual(stuck, ['b', 'c', 'd'])
    assert.equal(dagCore.layers(ids(graph), graph), null)
  })

  test('a self edge is a cycle and unknown parents are ignored', () => {
    assert.equal(dagCore.layers(['a'], { a: ['a'] }), null)
    assert.deepEqual(dagCore.layers(['a', 'b'], { b: ['a', 'ghost'] }), [['a'], ['b']])
  })

  test('strict holds what waits on an unknown parent', () => {
    const graph = { a: [], b: ['ghost'], c: ['b'] }
    const strict = dagCore.layerOf(ids(graph), graph, { strict: true })
    assert.deepEqual([[...strict[0]], strict[1]], [[['a', 0]], ['b', 'c']])
    const loose = dagCore.layerOf(ids(graph), graph)
    assert.deepEqual(
      [[...loose[0]], loose[1]],
      [
        [
          ['a', 0],
          ['b', 0],
          ['c', 1]
        ],
        []
      ]
    )
  })

  test('ready needs every parent satisfied', () => {
    assert.deepEqual(dagCore.ready(['b', 'c', 'd'], DIAMOND, new Set(['a', 'b'])), ['b', 'c'])
    assert.deepEqual(dagCore.ready(['d'], DIAMOND, new Set(['a', 'b', 'c'])), ['d'])
    assert.deepEqual(dagCore.ready(['d'], DIAMOND, new Set(['a', 'b'])), [])
  })

  test('ids that look like numbers keep their order', () => {
    const graph = new Map([
      ['10', []],
      ['2', ['10']]
    ])
    assert.deepEqual(dagCore.layers(['10', '2'], graph), [['10'], ['2']])
  })
})

describe('critical path and bottlenecks', () => {
  test('critical path is the longest chain with ties to the smaller id', () => {
    assert.deepEqual(dagCore.criticalPath(ids(DIAMOND), DIAMOND), ['a', 'b', 'd'])
    const two = { z: [], y: [] }
    assert.deepEqual(dagCore.criticalPath(ids(two), two), ['y'])
    assert.deepEqual(dagCore.criticalPath([], {}), [])
    assert.deepEqual(dagCore.criticalPath(['a'], { a: ['a'] }), [])
  })

  test('bottlenecks count transitive dependents', () => {
    assert.deepEqual(dagCore.bottlenecks(ids(DIAMOND), DIAMOND), [
      ['a', 3],
      ['b', 1],
      ['c', 1]
    ])
    assert.deepEqual(dagCore.bottlenecks(ids(DIAMOND), DIAMOND, { limit: 1 }), [['a', 3]])
    assert.deepEqual(dagCore.bottlenecks(['a', 'b'], {}), [])
  })
})

describe('shared scope pairs', () => {
  test('pairs name the shared entries and whether a direct edge joins them', () => {
    const scopes = [
      ['a', ['x.py', 'y.py']],
      ['b', ['y.py']],
      ['c', ['y.py']],
      ['d', ['z.py']]
    ]
    const parents = { b: ['a'], c: ['b'] }
    assert.deepEqual(dagCore.sharedScopePairs(scopes, parents), [
      ['a', 'b', ['y.py'], true],
      ['a', 'c', ['y.py'], false],
      ['b', 'c', ['y.py'], true]
    ])
  })

  test('as written, a directory and a file under it do not meet', () => {
    assert.deepEqual(
      dagCore.sharedScopePairs(
        [
          ['a', ['src/']],
          ['b', ['src/x.py']]
        ],
        {}
      ),
      []
    )
  })

  test('as paths, entries written differently meet', () => {
    const meeting = [
      ['src/', 'src/x.py'],
      ['src', 'src/x.py'],
      ['src/x.py', './src/x.py'],
      ['src//x.py', 'src/x.py'],
      ['src/x.py/', 'src/x.py'],
      ['src/*.py', 'src/x.py'],
      ['src/*.py', 'src/lib/y.py'],
      ['tests/test_*.py', 'tests/test_b.py'],
      ['*.md', 'docs/a.md'],
      ['.', 'a.py'],
      ['SRC/X.py', 'src/x.py'],
      ['src/a?.py', 'src/a1.py'],
      ['src\\x.py', 'src/x.py'],
      ['src/../lib/x.py', 'lib/x.py'],
      ['/src/x.py', '/src/x.py'],
      ['app/[slug]/*.tsx', 'app/[slug]/page.tsx'],
      // A glob beside a directory or another glob meets by its directory: a name with no suffix may be one.
      ['src/*.py', 'src/lib'],
      ['src/*.py', 'src/'],
      ['src/*.py', 'src/*.md'],
      ['*.md', 'src/'],
      ['*.md', 'docs/v1.2/'],
      // A double-star segment matches zero directories too.
      ['src/**/*.py', 'src/x.py'],
      ['**/*.md', 'README.md'],
      ['tests/**/test_*.py', 'tests/test_x.py'],
      ['docs/**/*.md', 'docs/a.md'],
      ['**/*.py', 'x.py'],
      ['src/**/*.py', 'src/a/b/x.py']
    ]
    const apart = [
      ['src/a', 'src/ab'],
      ['docs/x.md', 'docs/xy.md'],
      ['src/*.py', 'lib/x.py'],
      ['src/a/', 'src/ab/c.py'],
      ['app/[slug]/page.tsx', 'app/about/page.tsx'],
      ['/src/x.py', 'lib/x.py'],
      ['/src/x.py', 'src/x.py'],
      ['*.md', 'src/x.py'],
      ['src/*.py', 'src/x.md'],
      ['tests/test_a*.py', 'tests/test_b.py']
    ]
    for (const [first, second] of meeting) {
      assert.deepEqual(
        dagCore.sharedScopePairs(
          [
            ['a', [first]],
            ['b', [second]]
          ],
          {},
          { asPaths: true }
        ),
        [['a', 'b', [...new Set([first, second])].sort(), false]],
        `${first} meets ${second}`
      )
    }
    for (const [first, second] of apart) {
      assert.deepEqual(
        dagCore.sharedScopePairs(
          [
            ['a', [first]],
            ['b', [second]]
          ],
          {},
          { asPaths: true }
        ),
        [],
        `${first} stays apart from ${second}`
      )
    }
  })

  test('as paths, names each meeting entry as written and keeps the direct edge rule', () => {
    const scopes = [
      ['a', ['src/', 'README.md']],
      ['b', ['./src/x.py', 'src/y.py', 'docs/b.md']],
      ['c', ['src/x.py']]
    ]
    const parents = { b: ['a'], c: ['b'] }
    assert.deepEqual(dagCore.sharedScopePairs(scopes, parents, { asPaths: true }), [
      ['a', 'b', ['./src/x.py', 'src/', 'src/y.py'], true],
      ['a', 'c', ['src/', 'src/x.py'], false],
      ['b', 'c', ['./src/x.py', 'src/x.py'], true]
    ])
  })
})

describe('pathInScope (Aster: the write-scope guard)', () => {
  test('a directory holds what is under it, a glob matches below its directory', () => {
    assert.equal(dagCore.pathInScope('analysis/report.md', ['analysis/']), true)
    assert.equal(dagCore.pathInScope('./analysis/sub/x.csv', ['analysis']), true)
    assert.equal(dagCore.pathInScope('analysis2/x.md', ['analysis']), false)
    assert.equal(dagCore.pathInScope('paper/sections/intro.tex', ['paper/sections/*.tex']), true)
    assert.equal(dagCore.pathInScope('paper/main.tex', ['paper/sections/*.tex']), false)
    assert.equal(dagCore.pathInScope('figures/a/b.py', ['figures/**/*.py']), true)
    assert.equal(dagCore.pathInScope('figures/b.py', ['figures/**/*.py']), true)
    assert.equal(dagCore.pathInScope('src/model.py', ['paper/', 'figures/']), false)
    assert.equal(dagCore.pathInScope('anything.txt', ['.']), true)
  })
})
