#!/usr/bin/env node
// The figure kit reads icons, stock photos and illustrations beside itself (new URL(..., import.meta.url)),
// so an orcad slot must ship them next to its bundled kit. src/shared/orcad-artifacts.ts has to stay
// import-free (build scripts load it with Node's type stripping), so the file list is written into it
// between two markers instead of being read from the folder at run time. This keeps it in step.
//
//   node config/scripts/generate-orcad-research-vendor-assets.mjs           rewrite the block
//   node config/scripts/generate-orcad-research-vendor-assets.mjs --check   fail when it is stale
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import process from 'node:process'

const ROOT = join(import.meta.dirname, '..', '..')
const HARNESS = join(ROOT, 'src', 'research-harness')
const TARGET = join(ROOT, 'src', 'shared', 'orcad-artifacts.ts')
// Why not vendor/mathjax: the kit bundle inlines it (`import('./vendor/mathjax/tex-svg.mjs')`).
const FOLDERS = ['icons', 'illustrations', 'photos']
const BEGIN = '// BEGIN generated: orcad research vendor assets'
const END = '// END generated: orcad research vendor assets'

function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    return entry.isDirectory() ? filesUnder(path) : [path]
  })
}

/** Paths relative to src/research-harness, in a stable order. */
export function vendorAssetFiles() {
  return FOLDERS.flatMap((folder) => filesUnder(join(HARNESS, 'vendor', folder)))
    .map((file) => relative(HARNESS, file).split('\\').join('/'))
    .toSorted()
}

/** One line per folder (file names never hold a space), so the list stays short in the source. */
export function renderVendorAssetBlock(files = vendorAssetFiles()) {
  const byFolder = new Map()
  for (const file of files) {
    const folder = file.slice(0, file.lastIndexOf('/'))
    byFolder.set(folder, [...(byFolder.get(folder) ?? []), file.slice(folder.length + 1)])
  }
  // Why wrapped by hand: oxfmt breaks a pair that passes 100 columns, and --check compares text.
  const lines = [...byFolder]
    .map(([folder, names]) => {
      const pair = `['${folder}', '${names.join(' ')}']`
      return `  ${pair}`.length < 100
        ? `  ${pair}`
        : `  [\n    '${folder}',\n    '${names.join(' ')}'\n  ]`
    })
    .join(',\n')
  return `${BEGIN} (config/scripts/generate-orcad-research-vendor-assets.mjs)\nconst ORCAD_RESEARCH_VENDOR_FOLDERS: readonly (readonly [string, string])[] = [\n${lines}\n]\n${END}`
}

/** `source` with the block between the markers replaced. */
export function withVendorAssetBlock(source, block = renderVendorAssetBlock()) {
  const start = source.indexOf(BEGIN)
  const end = source.indexOf(END)
  if (start === -1 || end === -1 || end < start) {
    throw new Error(`${TARGET} has no "${BEGIN}" ... "${END}" block`)
  }
  return source.slice(0, start) + block + source.slice(end + END.length)
}

if (process.argv[1] === import.meta.filename) {
  const current = readFileSync(TARGET, 'utf8')
  const next = withVendorAssetBlock(current)
  if (process.argv.includes('--check')) {
    if (next !== current) {
      console.error(
        'src/shared/orcad-artifacts.ts lists other vendor assets than src/research-harness/vendor has;' +
          ' run `node config/scripts/generate-orcad-research-vendor-assets.mjs`.'
      )
      process.exit(1)
    }
  } else if (next !== current) {
    writeFileSync(TARGET, next)
    console.log('Updated the orcad research vendor asset list in src/shared/orcad-artifacts.ts')
  }
}
