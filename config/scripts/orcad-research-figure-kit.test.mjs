// `figures run` on an orcad slot: the figure script's shim looks for the kit in the CLI's own
// folder. These stage a slot's research-harness folder as build-orcad.mjs does and draw a sample
// figure through it under plain Node, as an agent on a server does.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import {
  ORCAD_ARTIFACTS,
  ORCAD_RESEARCH_FIGURE_KIT_FILENAME,
  ORCAD_RESEARCH_HARNESS_CLI_FILENAME,
  ORCAD_RESEARCH_VENDOR_ASSET_SOURCES
} from '../../src/shared/orcad-artifacts.ts'
import { buildOrcadResearchHarness } from './orcad-entry-build.mjs'
import { smokeOrcadFigureRun, stageOrcadResearchFigureKit } from './orcad-research-figure-kit.mjs'
import { vendorAssetFiles, withVendorAssetBlock } from './generate-orcad-research-vendor-assets.mjs'

const root = join(import.meta.dirname, '..', '..')
const directory = mkdtempSync(join(tmpdir(), 'orcad-figure-kit-'))
const bare = join(directory, 'bare')
const slot = join(directory, 'slot')
const inSlot = (base, filename) => join(base, ...filename.split('/'))

beforeAll(async () => {
  await buildOrcadResearchHarness(inSlot(bare, ORCAD_RESEARCH_HARNESS_CLI_FILENAME))
  await buildOrcadResearchHarness(inSlot(slot, ORCAD_RESEARCH_HARNESS_CLI_FILENAME))
  await stageOrcadResearchFigureKit(root, slot)
}, 120_000)

afterAll(() => {
  rmSync(directory, { recursive: true, force: true })
})

it('runs a figure script, icon included, through the slot’s bundled harness', () => {
  expect(() => smokeOrcadFigureRun(slot)).not.toThrow()
}, 150_000)

it('fails on a slot that ships only the CLI bundle, which is how `figures run` was', () => {
  expect(() => smokeOrcadFigureRun(bare)).toThrow(/figure kit was not found/)
}, 150_000)

it('ships the kit and every asset it reads, and lists them as artifacts', () => {
  const listed = new Set(ORCAD_ARTIFACTS.map((artifact) => artifact.filename))
  expect(listed.has(ORCAD_RESEARCH_FIGURE_KIT_FILENAME)).toBe(true)
  expect(existsSync(inSlot(slot, ORCAD_RESEARCH_FIGURE_KIT_FILENAME))).toBe(true)
  for (const { filename } of ORCAD_RESEARCH_VENDOR_ASSET_SOURCES) {
    expect(listed.has(filename), filename).toBe(true)
    expect(existsSync(inSlot(slot, filename)), filename).toBe(true)
  }
})

it('keeps the vendor asset list in src/shared/orcad-artifacts.ts in step with the folder', () => {
  const source = readFileSync(join(root, 'src', 'shared', 'orcad-artifacts.ts'), 'utf8')
  // Run `node config/scripts/generate-orcad-research-vendor-assets.mjs` when this fails.
  expect(withVendorAssetBlock(source) === source).toBe(true)
  expect(ORCAD_RESEARCH_VENDOR_ASSET_SOURCES.map(({ source: path }) => path).toSorted()).toEqual(
    vendorAssetFiles().map((file) => `src/research-harness/${file}`)
  )
})

it('fails when the vendored icons are not beside the kit', () => {
  // Last on purpose: it takes the assets out of the staged slot.
  rmSync(inSlot(slot, 'research-harness/vendor'), { recursive: true, force: true })
  expect(() => smokeOrcadFigureRun(slot)).toThrow(/ENOENT/)
}, 150_000)
