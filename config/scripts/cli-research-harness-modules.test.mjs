import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { runProcess } from '@orca/process-host'
import { afterEach, describe, expect, it } from 'vitest'
import { buildCli } from './build-cli.mjs'
import {
  collectCliResearchHarnessModules,
  copyCliResearchHarness
} from './cli-research-harness-modules.mjs'

const require = createRequire(import.meta.url)
const directories = []
afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

function temporaryDirectory(prefix) {
  const directory = mkdtempSync(join(tmpdir(), prefix))
  directories.push(directory)
  return directory
}

function write(root, files) {
  for (const [path, source] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    writeFileSync(join(root, path), source)
  }
}

function listFiles(directory, prefix = '') {
  return readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? listFiles(join(directory, entry.name), `${prefix}${entry.name}/`)
        : [`${prefix}${entry.name}`]
    )
    .sort()
}

/** A source tree and the CLI output tsc leaves for it: relative requires of the harness. */
function fixture(extraHarness = {}, extraOut = {}) {
  const root = temporaryDirectory('aster-cli-harness-')
  write(root, {
    'src/research-harness/chains.mjs': [
      "import { limit } from './limits.mjs'",
      "export { shape } from './shape.mjs'",
      'export const lazy = () => import("./lazy.mjs")',
      'export const chains = limit'
    ].join('\n'),
    'src/research-harness/limits.mjs': 'export const limit = 3\n',
    'src/research-harness/shape.mjs': 'export const shape = 1\n',
    'src/research-harness/lazy.mjs': 'export default 2\n',
    'src/research-harness/report.mjs': 'export const report = () => "report"\n',
    'src/research-harness/unused.mjs': 'export const unused = 0\n',
    'src/research-harness/chains.test.mjs': 'throw new Error("tests are not shipped")\n',
    'src/research-harness/chains.d.mts': 'export const chains: number\n',
    ...extraHarness
  })
  write(root, {
    'out/shared/model-work-categories.js':
      'const chains = require("../research-harness/chains.mjs");\nexports.x = chains\n',
    'out/cli/handlers/report.js':
      'exports.report = async () => (await import("../../research-harness/report.mjs")).report()\n',
    ...extraOut
  })
  return { root, outDir: join(root, 'out'), harnessDir: join(root, 'src', 'research-harness') }
}

describe('collectCliResearchHarnessModules', () => {
  it('finds the modules the output loads and everything they import in turn', () => {
    const { outDir, harnessDir } = fixture()

    expect(collectCliResearchHarnessModules({ outDir, harnessDir })).toEqual([
      'chains.mjs',
      'lazy.mjs',
      'limits.mjs',
      'report.mjs',
      'shape.mjs'
    ])
  })

  it('ignores import-shaped text and look-alike paths', () => {
    const { outDir, harnessDir } = fixture(
      {},
      {
        'out/cli/notes.js': [
          '// require("../research-harness/unused.mjs")',
          'const text = "import(\'../research-harness/unused.mjs\')"',
          'const bundled = require("./bundled-research-harness")',
          'const results = require("../shared/research/research-harness-results")'
        ].join('\n')
      }
    )

    expect(collectCliResearchHarnessModules({ outDir, harnessDir })).not.toContain('unused.mjs')
  })

  it('names the importer when a required module is not in the harness', () => {
    const { outDir, harnessDir } = fixture(
      {},
      { 'out/shared/gone.js': 'require("../research-harness/removed.mjs")\n' }
    )

    expect(() => collectCliResearchHarnessModules({ outDir, harnessDir })).toThrow(
      /shared\/gone\.js loads removed\.mjs/
    )
  })

  it('refuses a harness module that reaches outside the harness', () => {
    const { outDir, harnessDir } = fixture({
      'src/research-harness/report.mjs': 'import "../shared/product-brand.json"\n'
    })

    expect(() => collectCliResearchHarnessModules({ outDir, harnessDir })).toThrow(
      /report\.mjs imports \.\.\/shared\/product-brand\.json, outside the research harness/
    )
  })
})

describe('copyCliResearchHarness', () => {
  it('lays the modules beside the compiled CLI without tests, types or unrelated files', () => {
    const { root, outDir } = fixture()

    copyCliResearchHarness({ root, outDir })

    expect(listFiles(join(outDir, 'research-harness'))).toEqual([
      'chains.mjs',
      'lazy.mjs',
      'limits.mjs',
      'report.mjs',
      'shape.mjs'
    ])
    // The very path tsc emitted resolves, and loads the modules it imports.
    const { x } = require(join(outDir, 'shared', 'model-work-categories.js'))
    expect([x.chains, x.shape]).toEqual([3, 1])
  })

  it('replaces a copy left by an earlier build', () => {
    const { root, outDir } = fixture()
    write(root, { 'out/research-harness/stale.mjs': 'export {}\n' })

    copyCliResearchHarness({ root, outDir })
    expect(existsSync(join(outDir, 'research-harness', 'stale.mjs'))).toBe(false)

    rmSync(join(outDir, 'shared'), { recursive: true })
    rmSync(join(outDir, 'cli'), { recursive: true })
    copyCliResearchHarness({ root, outDir })
    expect(existsSync(join(outDir, 'research-harness'))).toBe(false)
  })
})

describe('Aster desktop packaging', () => {
  it('unpacks the harness modules beside the unpacked CLI', () => {
    const { FileMatcher } = require('app-builder-lib/out/fileMatcher')
    const { asarUnpack } = require('../electron-builder-aster.config.cjs')
    const isUnpacked = new FileMatcher('/app', '/dest', (value) => value, asarUnpack).createFilter()

    for (const path of ['out/cli/index.js', 'out/research-harness/research-model-chains.mjs']) {
      expect(isUnpacked(join('/app', path), { isDirectory: () => false })).toBe(true)
    }
  })
})

describe('the compiled CLI', () => {
  it('starts from a plain build output and loads the harness modules its commands need', async () => {
    const root = temporaryDirectory('aster-cli-start-')
    const outDir = join(root, 'out')
    // Output outside the checkout, like a packaged app, still finds its packages through here.
    symlinkSync(resolve('node_modules'), join(root, 'node_modules'), 'junction')
    await buildCli({ outDir })
    writeFileSync(join(outDir, 'package.json'), '{"type":"commonjs"}\n')
    const home = join(root, 'home')
    mkdirSync(home)

    const run = (args) =>
      runProcess({
        program: process.execPath,
        args: [join(outDir, 'cli', 'index.js'), ...args],
        cwd: root,
        env: { PATH: process.env.PATH, HOME: home, NODE_PATH: '' },
        timeoutMs: 60_000
      })
    // `--help` loads every command spec, which is where the static requires of the harness run.
    for (const command of [
      'research graph',
      'research memory',
      'research log',
      'research evidence',
      'research state brief',
      'research wait',
      'research model resolve',
      'gpu fit',
      'gpu status'
    ]) {
      const result = await run([...command.split(' '), '--help'])
      expect(result.code, `${command}: ${result.stderr}`).toBe(0)
      expect(result.stdout).toContain(`aster ${command}`)
    }
    // These commands import their harness module only when they run.
    const fit = await run(
      'gpu fit --params-b 1 --layers 16 --heads 16 --head-dim 64 --vram 80 --json'.split(' ')
    )
    expect(fit.code, fit.stderr).toBe(0)
    expect(JSON.parse(fit.stdout)).toMatchObject({ ok: true, fits: true })
    const route = await run(
      'research model resolve --category writing --provider claude --project'
        .split(' ')
        .concat(root, '--json')
    )
    expect(route.code, route.stderr).toBe(0)
    expect(JSON.parse(route.stdout)).toMatchObject({ ok: true, category: 'writing' })
  }, 120_000)
})
