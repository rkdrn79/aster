// Ported line for line from oh-my-hermes `src/plugin_bundle/omh/dag_core.py` (commit 71ce2a0, MIT,
// copyright (c) 2026 oh-my-hermes contributors). Python tuples are arrays and dicts are Maps, so a
// node id that looks like a number keeps its place. See THIRD_PARTY_NOTICES.md.
//
// The one DAG core of a research graph: dependency checks, layers, critical path, bottlenecks and
// shared write scopes. Pure: no node:* imports, no clock, no files, so the harness, the main
// process, orcad and the renderer all import this file (`src/shared/research/research-graph-topology.ts`).
//
// A graph is a sequence of node ids and, per node, the ids it depends on (its parents), as a Map or
// a plain object. A parent that is not one of the ids is ignored by the topology functions
// (`layerOf` can instead hold what waits on it), so a caller checks its references first
// (`edgeProblem`). A layer is a node's longest path from a node with no parent; it orders, it never
// gates.

export const UNKNOWN_DEPENDENCY = 'unknown_dependency'
export const SELF_DEPENDENCY = 'self_dependency'
export const BOTTLENECK_LIMIT = 3

function parentsOf(parents, node) {
  const listed = parents instanceof Map ? parents.get(node) : parents?.[node]
  return listed ?? []
}

function parentEntries(parents) {
  return parents instanceof Map ? [...parents.entries()] : Object.entries(parents ?? {})
}

function has(collection, item) {
  return typeof collection.has === 'function' ? collection.has(item) : collection.includes(item)
}

function unique(ids) {
  const seen = new Set()
  const ordered = []
  for (const node of ids) {
    if (!seen.has(node)) {
      seen.add(node)
      ordered.push(node)
    }
  }
  return ordered
}

/** The first wrong reference in `parents`: [UNKNOWN_DEPENDENCY | SELF_DEPENDENCY, the parent], or null. */
export function edgeProblem(node, parents, known) {
  for (const parent of parents) {
    if (!has(known, parent)) {
      return [UNKNOWN_DEPENDENCY, parent]
    }
    if (parent === node) {
      return [SELF_DEPENDENCY, parent]
    }
  }
  return null
}

/**
 * Each placed node's layer, and the nodes left unplaced (on a cycle or below one), in `ids` order.
 *
 * A node is placed in the round after the last of its parents was, so its layer is its longest path
 * from a node with no parent. A self edge is a cycle. A parent outside `ids` is ignored, unless
 * `strict`: then it is never placed, and neither is anything that waits on it.
 */
export function layerOf(ids, parents, { strict = false } = {}) {
  const order = unique(ids)
  const known = new Set(order)
  const edges = new Map(
    order.map((node) => [
      node,
      new Set([...parentsOf(parents, node)].filter((parent) => strict || known.has(parent)))
    ])
  )
  const placed = new Map()
  let remaining = order
  let depth = 0
  while (remaining.length) {
    const ready = remaining.filter((node) =>
      [...edges.get(node)].every((parent) => placed.has(parent))
    )
    if (!ready.length) {
      break
    }
    for (const node of ready) {
      placed.set(node, depth)
    }
    remaining = remaining.filter((node) => !placed.has(node))
    depth += 1
  }
  return [placed, remaining]
}

/** The nodes by layer, in `ids` order within each; null when the graph holds a cycle. */
export function layers(ids, parents) {
  const [placed, stuck] = layerOf(ids, parents)
  if (stuck.length) {
    return null
  }
  const order = unique(ids)
  const depth = Math.max(-1, ...placed.values()) + 1
  return Array.from({ length: depth }, (_, index) =>
    order.filter((node) => placed.get(node) === index)
  )
}

/** The candidates every one of whose parents is satisfied, in candidate order. */
export function ready(candidates, parents, satisfied) {
  return unique(candidates).filter((node) =>
    [...parentsOf(parents, node)].every((parent) => has(satisfied, parent))
  )
}

function byLayerThenId(placed) {
  return (left, right) =>
    placed.get(left) - placed.get(right) || (left < right ? -1 : left > right ? 1 : 0)
}

/** The longest chain of nodes, first to last; ties go to the smaller id. Empty for a cyclic or empty graph. */
export function criticalPath(ids, parents) {
  const [placed, stuck] = layerOf(ids, parents)
  if (stuck.length || !placed.size) {
    return []
  }
  const known = new Set(placed.keys())
  const length = new Map()
  const previous = new Map()
  for (const node of [...placed.keys()].sort(byLayerThenId(placed))) {
    let best = ''
    const listed = [...new Set([...parentsOf(parents, node)].filter((parent) => known.has(parent)))]
    for (const parent of listed.sort()) {
      if (!best || length.get(parent) > length.get(best)) {
        best = parent
      }
    }
    length.set(node, 1 + (best ? length.get(best) : 0))
    if (best) {
      previous.set(node, best)
    }
  }
  const end = [...placed.keys()].sort(
    (left, right) =>
      length.get(right) - length.get(left) || (left < right ? -1 : left > right ? 1 : 0)
  )[0]
  const path = [end]
  while (previous.has(path.at(-1))) {
    path.push(previous.get(path.at(-1)))
  }
  return path.toReversed()
}

/** The nodes the most others wait on, directly or not, as [id, how many]; only nodes something waits on. */
export function bottlenecks(ids, parents, { limit = BOTTLENECK_LIMIT } = {}) {
  const order = unique(ids)
  const known = new Set(order)
  const children = new Map(order.map((node) => [node, new Set()]))
  for (const node of order) {
    for (const parent of parentsOf(parents, node)) {
      if (known.has(parent) && parent !== node) {
        children.get(parent).add(node)
      }
    }
  }
  const counts = []
  for (const node of order) {
    const below = new Set()
    const frontier = [...children.get(node)]
    while (frontier.length) {
      const current = frontier.pop()
      if (!below.has(current) && current !== node) {
        below.add(current)
        frontier.push(...children.get(current))
      }
    }
    if (below.size) {
      counts.push([node, below.size])
    }
  }
  return counts
    .sort(
      (left, right) => right[1] - left[1] || (left[0] < right[0] ? -1 : left[0] > right[0] ? 1 : 0)
    )
    .slice(0, limit)
}

// Python's posixpath.normpath for a path with no leading `/` (the caller strips it).
function normpath(text) {
  const parts = []
  for (const part of text.split('/')) {
    if (part === '' || part === '.') {
      continue
    }
    if (part !== '..' || (parts.length && parts.at(-1) === '..')) {
      parts.push(part)
    } else if (parts.length) {
      parts.pop()
    } else {
      parts.push(part)
    }
  }
  return parts.join('/') || '.'
}

// Python's posixpath.splitext(name)[1]: the last `.suffix`, never a name's leading dots.
function suffix(name) {
  const dot = name.lastIndexOf('.')
  return dot > 0 && /[^.]/.test(name.slice(0, dot)) ? name.slice(dot) : ''
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
}

// Python's fnmatch.translate: `*` crosses `/`, `[!x]` negates, an unclosed `[` is literal.
function fnmatchcase(name, pattern) {
  let index = 0
  let source = ''
  while (index < pattern.length) {
    const char = pattern[index]
    index += 1
    if (char === '*') {
      while (pattern[index] === '*') {
        index += 1
      }
      source += '[\\s\\S]*'
    } else if (char === '?') {
      source += '[\\s\\S]'
    } else if (char === '[') {
      let end = index
      if (pattern[end] === '!') {
        end += 1
      }
      if (pattern[end] === ']') {
        end += 1
      }
      while (end < pattern.length && pattern[end] !== ']') {
        end += 1
      }
      if (end >= pattern.length) {
        source += '\\['
      } else {
        let stuff = pattern.slice(index, end).replace(/\\/g, '\\\\').replace(/]/g, '\\]')
        index = end + 1
        if (!stuff) {
          source += '(?!)'
        } else if (stuff === '!') {
          source += '[\\s\\S]'
        } else {
          if (stuff[0] === '!') {
            stuff = `^${stuff.slice(1)}`
          } else if (stuff[0] === '^' || stuff[0] === '[') {
            stuff = `\\${stuff}`
          }
          source += `[${stuff}]`
        }
      }
    } else {
      source += escapeRegex(char)
    }
  }
  return new RegExp(`^(?:${source})$`).test(name)
}

/**
 * A write-scope entry for `sharedScopePairs` `asPaths`: [the segments it writes under, its glob, its file].
 *
 * `\` reads as `/`, case is folded and the rest goes through posix normpath, so `./`, a repeated or
 * trailing `/` and `x/..` change nothing; a leading `/` stays a first `/` segment. A `*` or `?`
 * glob writes under the directory before the segment holding it, and keeps its whole pattern, with
 * a double star and its slash read as `*` (`*` already crosses `/`, so `src/<double star>/x.py`
 * meets `src/x.py`) and `[` escaped (`app/[slug]/page.tsx` names a file far more often than a write scope holds a character
 * class). The file is the normalised path when the entry is neither a glob nor written as a
 * directory (a trailing `/`) and its last segment has a suffix; else "".
 */
export function scopePath(entry) {
  const text = entry.replaceAll('\\', '/').toLowerCase()
  const absolute = text.startsWith('/')
  const normal = normpath(text.replace(/^\/+/, '') || '.')
  const segments = normal === '.' ? [] : normal.split('/')
  const globbed = segments
    .map((segment, index) => (segment.includes('*') || segment.includes('?') ? index : -1))
    .filter((index) => index !== -1)
  const under = [
    ...(absolute ? ['/'] : []),
    ...(globbed.length ? segments.slice(0, globbed[0]) : segments)
  ]
  const whole = (absolute ? '/' : '') + segments.join('/')
  const pattern = globbed.length ? whole.replaceAll('**/', '*').replaceAll('[', '[[]') : ''
  const concrete =
    !globbed.length && !text.endsWith('/') && segments.length > 0 && suffix(segments.at(-1))
  return [under, pattern, concrete ? whole : '']
}

function startsWith(list, prefix) {
  return prefix.length <= list.length && prefix.every((item, index) => list[index] === item)
}

/**
 * Whether two `scopePath` entries may write one path: one writes under the other, and a glob beside
 * a file matches it (`*` crosses `/`). A glob beside a glob or a directory meets by its directory alone.
 */
export function scopesMeet(first, second) {
  const [firstUnder, firstGlob, firstFile] = first
  const [secondUnder, secondGlob, secondFile] = second
  if (!startsWith(secondUnder, firstUnder) && !startsWith(firstUnder, secondUnder)) {
    return false
  }
  if (firstGlob && secondFile) {
    return fnmatchcase(secondFile, firstGlob)
  }
  if (secondGlob && firstFile) {
    return fnmatchcase(firstFile, secondGlob)
  }
  return true
}

/**
 * Every pair of nodes whose scopes name a same entry: [first, second, the shared entries, joined by an edge].
 *
 * Entries are compared as written, unless `asPaths`: then two entries meet as `scopesMeet` says
 * (`src` and `src/x.py` meet, `src/a` and `src/ab` do not, `*.md` meets `docs/a.md` and not
 * `src/x.py`), and the shared entries are every entry of either node that meets one of the other's,
 * as written. Joined means one of the two lists the other as a parent directly; an order through a
 * third node does not count.
 */
export function sharedScopePairs(scopes, parents, { asPaths = false } = {}) {
  const edges = new Set()
  for (const [node, listed] of parentEntries(parents)) {
    for (const parent of listed) {
      edges.add(`${node}\u0000${parent}`)
    }
  }
  const indexed = scopes.map(([node, scope]) => [
    node,
    new Map([...scope].map((entry) => [entry, asPaths ? scopePath(entry) : [[entry], '', '']]))
  ])
  const pairs = []
  for (let position = 0; position < indexed.length; position += 1) {
    const [first, firstScope] = indexed[position]
    for (const [second, secondScope] of indexed.slice(position + 1)) {
      const shared = new Set()
      for (const [firstEntry, firstPath] of firstScope) {
        for (const [secondEntry, secondPath] of secondScope) {
          if (scopesMeet(firstPath, secondPath)) {
            shared.add(firstEntry)
            shared.add(secondEntry)
          }
        }
      }
      if (shared.size) {
        const joined = edges.has(`${first}\u0000${second}`) || edges.has(`${second}\u0000${first}`)
        pairs.push([first, second, [...shared].sort(), joined])
      }
    }
  }
  return pairs
}

/**
 * Whether a path a node writes falls inside one of its scope entries (the write-scope guard's test).
 * Both sides are read the way `scopePath` reads an entry: a directory holds what is under it, a
 * file holds itself, and a glob matches the whole normalised path below its directory.
 */
export function pathInScope(path, scope) {
  const text = path.replaceAll('\\', '/').toLowerCase()
  const absolute = text.startsWith('/')
  const normal = normpath(text.replace(/^\/+/, '') || '.')
  const segments = [...(absolute ? ['/'] : []), ...(normal === '.' ? [] : normal.split('/'))]
  const whole = (absolute ? '/' : '') + (normal === '.' ? '' : normal)
  return [...scope].some((entry) => {
    const [under, glob] = scopePath(entry)
    return startsWith(segments, under) && (!glob || fnmatchcase(whole, glob))
  })
}
