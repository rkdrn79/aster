import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript-api'

// The compiled CLI is plain tsc output, so a `../research-harness/x.mjs` import in src/cli or
// src/shared stays a runtime require. The harness sources live in src/research-harness, so the
// build lays down the modules the CLI reaches as <outDir>/research-harness, where those paths land.

const HARNESS_OUTPUT_NAME = 'research-harness'
const COMPILED_EXTENSIONS = /\.(?:c|m)?js$/

function isInside(root, target) {
  const path = relative(root, target)
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

function* compiledFiles(directory, skip) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && file !== skip) {
        yield* compiledFiles(file, skip)
      }
    } else if (entry.isFile() && COMPILED_EXTENSIONS.test(entry.name)) {
      yield file
    }
  }
}

/** Relative module specifiers a script loads with import, export-from, dynamic import or require. */
function relativeSpecifiers(source) {
  return ts
    .preProcessFile(source, true, true)
    .importedFiles.map((imported) => imported.fileName)
    .filter((specifier) => specifier.startsWith('.'))
}

/**
 * The harness files the compiled CLI needs: every `research-harness/*` path its output loads, plus
 * whatever those modules import in turn. Paths are relative to src/research-harness.
 */
export function collectCliResearchHarnessModules({ outDir, harnessDir }) {
  const harnessOutput = join(outDir, HARNESS_OUTPUT_NAME)
  const pending = []
  for (const file of compiledFiles(outDir, harnessOutput)) {
    const source = readFileSync(file, 'utf8')
    if (!source.includes(HARNESS_OUTPUT_NAME)) {
      continue
    }
    for (const specifier of relativeSpecifiers(source)) {
      const target = resolve(dirname(file), specifier)
      if (isInside(harnessOutput, target)) {
        pending.push({ file: join(harnessDir, relative(harnessOutput, target)), importer: file })
      }
    }
  }

  const modules = new Set()
  while (pending.length > 0) {
    const { file, importer } = pending.pop()
    if (modules.has(file)) {
      continue
    }
    let source
    try {
      source = readFileSync(file, 'utf8')
    } catch {
      throw new Error(
        `[build-cli] ${relative(outDir, importer)} loads ${relative(harnessDir, file)}, ` +
          `which is not in ${harnessDir}`
      )
    }
    modules.add(file)
    for (const specifier of relativeSpecifiers(source)) {
      const target = resolve(dirname(file), specifier)
      if (!isInside(harnessDir, target)) {
        throw new Error(
          `[build-cli] ${relative(harnessDir, file)} imports ${specifier}, outside the research harness`
        )
      }
      pending.push({ file: target, importer: file })
    }
  }
  return [...modules].map((file) => relative(harnessDir, file)).sort()
}

/**
 * Copies those files to <outDir>/research-harness. The CLI reaches them by relative path from
 * out/cli and out/shared, so this one layout serves a dev checkout, the packaged app (whose
 * electron-builder config unpacks out/research-harness beside out/cli) and any tarball of out/.
 */
export function copyCliResearchHarness({ root, outDir }) {
  const harnessDir = join(root, 'src', HARNESS_OUTPUT_NAME)
  const destination = join(outDir, HARNESS_OUTPUT_NAME)
  const modules = collectCliResearchHarnessModules({ outDir, harnessDir })
  // Stale copies of removed modules must not keep an import working that the source no longer has.
  rmSync(destination, { recursive: true, force: true })
  for (const module of modules) {
    mkdirSync(dirname(join(destination, module)), { recursive: true })
    copyFileSync(join(harnessDir, module), join(destination, module))
  }
  return modules
}
