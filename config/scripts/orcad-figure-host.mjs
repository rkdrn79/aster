import { build } from 'esbuild'
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  ORCAD_FIGURE_HOST_ASSET_SOURCES,
  ORCAD_FIGURE_HOST_WORKER_ENTRY
} from '../../src/shared/orcad-artifacts.ts'
import { ORCAD_COMMONJS_MODULE_OPTIONS } from './orcad-entry-build.mjs'

export const FIGURE_HOST_WORKER_SOURCE = 'src/main/research/figure-host/figure-host-worker.ts'

// Why left out: Excalidraw reaches Mermaid only from its text-to-diagram dialog, which an export
// never opens, and it would triple the worker's size.
const UNUSED_EXCALIDRAW_PARTS = /^@excalidraw\/mermaid-to-excalidraw$/

const omitUnusedExcalidrawParts = {
  name: 'figure-host-omit-unused',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: UNUSED_EXCALIDRAW_PARTS }, (args) => ({
      path: args.path,
      namespace: 'figure-host-omitted'
    }))
    pluginBuild.onLoad({ filter: /.*/, namespace: 'figure-host-omitted' }, () => ({
      contents: 'module.exports = {}',
      loader: 'js'
    }))
  }
}

/** The render worker as one CommonJS file: Excalidraw's export, happy-dom and resvg's loader. */
export function buildOrcadFigureHostWorker(root, outfile) {
  return build({
    ...ORCAD_COMMONJS_MODULE_OPTIONS,
    entryPoints: [join(root, FIGURE_HOST_WORKER_SOURCE)],
    bundle: true,
    platform: 'node',
    target: 'node18',
    format: 'cjs',
    outfile,
    plugins: [omitUnusedExcalidrawParts],
    metafile: true,
    minify: true,
    legalComments: 'eof',
    sourcemap: false,
    define: {
      ...ORCAD_COMMONJS_MODULE_OPTIONS.define,
      // Why: jotai (Excalidraw's state) reads Vite's mode from import.meta.env, which CommonJS has not.
      'import.meta.env': '{"MODE":"production"}',
      'process.env.NODE_ENV': '"production"'
    },
    logLevel: 'error'
  })
}

/** Copies resvg's WASM, the fonts and their notices, then builds the worker beside orcad.js. */
export async function stageOrcadFigureHost(root, outputDir) {
  for (const asset of ORCAD_FIGURE_HOST_ASSET_SOURCES) {
    const destination = join(outputDir, ...asset.filename.split('/'))
    mkdirSync(dirname(destination), { recursive: true })
    copyFileSync(join(root, ...asset.source.split('/')), destination)
  }
  return buildOrcadFigureHostWorker(root, join(outputDir, ORCAD_FIGURE_HOST_WORKER_ENTRY))
}
