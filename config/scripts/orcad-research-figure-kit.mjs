// What `figures run` needs on a server, beside the bundled harness CLI: the figure kit and the
// assets it reads. The CLI bundle (orcad-entry-build.mjs) is one file with no kit in it; the
// figure script's shim imports `research-figures-kit.mjs` from the CLI's own folder, so without
// these `figures run` on an orcad slot died with "Aster's figure kit was not found".
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  ORCAD_RESEARCH_FIGURE_KIT_FILENAME,
  ORCAD_RESEARCH_HARNESS_CLI_FILENAME,
  ORCAD_RESEARCH_VENDOR_ASSET_SOURCES
} from '../../src/shared/orcad-artifacts.ts'
import { runProcessSync } from '@orca/process-host'

/** One ESM file that imports only Node built-ins; MathJax is inlined with it. */
export async function buildOrcadResearchFigureKit(root, outfile) {
  await build({
    entryPoints: [join(root, 'src/research-harness/research-figures-kit.mjs')],
    bundle: true,
    platform: 'node',
    target: 'node18',
    format: 'esm',
    outfile,
    // Why unminified: like the CLI beside it, a person can follow what a figure script ran.
    minify: false,
    sourcemap: false,
    logLevel: 'error'
  })
}

/** Builds the kit and copies the icons, photos and illustrations it reads into `outputDir`. */
export async function stageOrcadResearchFigureKit(root, outputDir) {
  for (const asset of ORCAD_RESEARCH_VENDOR_ASSET_SOURCES) {
    const destination = join(outputDir, ...asset.filename.split('/'))
    mkdirSync(dirname(destination), { recursive: true })
    copyFileSync(join(root, ...asset.source.split('/')), destination)
  }
  await buildOrcadResearchFigureKit(
    root,
    join(outputDir, ...ORCAD_RESEARCH_FIGURE_KIT_FILENAME.split('/'))
  )
}

/** A figure script that draws with the kit and also reads a vendored icon from disk. */
const SMOKE_SCRIPT = `import { openFigure } from './aster-figures-kit.mjs'
const fig = await openFigure(new URL('../smoke.excalidraw', import.meta.url))
fig.box({ id: 'enc', x: 8, y: 8, w: 96, h: 48, label: 'encoder $E_\\\\theta$', color: 'accent' })
fig.box({ id: 'dec', x: 160, y: 8, w: 96, h: 48, label: 'decoder' })
fig.arrow({ id: 'flow', from: 'enc', to: 'dec' })
fig.icon('fire', { id: 'flame', x: 112, y: 12, size: 24, asked: true })
await fig.save()
`

/**
 * Draws a sample figure through the slot's own harness (`figures new`, then `figures run`), as an
 * agent on a server does, and throws with what it printed when that fails. A home of its own keeps
 * `figures run` from leaving its "last harness" note in the builder's.
 */
export function smokeOrcadFigureRun(slotDir) {
  const cli = join(slotDir, ...ORCAD_RESEARCH_HARNESS_CLI_FILENAME.split('/'))
  const work = mkdtempSync(join(tmpdir(), 'orcad-figure-run-'))
  const project = join(work, 'project')
  const run = (...args) =>
    runProcessSync({
      program: process.execPath,
      args: [cli, ...args, '--project', project, '--json'],
      cwd: work,
      env: { ...process.env, HOME: work, USERPROFILE: work, ASTER_HARNESS: '' },
      timeoutMs: 120_000
    })
  try {
    mkdirSync(project, { recursive: true })
    for (const args of [['init'], ['figures', 'new', '--name', 'smoke']]) {
      const done = run(...args)
      if (done.code !== 0) {
        throw new Error(`[build-orcad] \`${args.join(' ')}\` failed:\n${done.stdout}${done.stderr}`)
      }
    }
    writeFileSync(join(project, '.aster', 'figures', 'src', 'smoke.figure.mjs'), SMOKE_SCRIPT)
    const done = run('figures', 'run', '--figure', 'smoke')
    const result = done.code === 0 ? JSON.parse(done.stdout) : null
    if (!result || result.exitCode !== 0) {
      throw new Error(
        `[build-orcad] \`figures run\` does not work from the bundled harness:\n${done.stdout}${done.stderr}`
      )
    }
  } finally {
    rmSync(work, { recursive: true, force: true })
  }
}
