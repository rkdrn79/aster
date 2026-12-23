import { lstat, readFile, realpath } from 'node:fs/promises'
import { auditClaims, readClaimsLedger } from './research-claims.mjs'
import { readCatalogView, withCatalogSnapshot } from './research-catalog.mjs'
import { readExperimentBrief } from './research-experiment-brief.mjs'
import { HarnessError } from './research-harness-error.mjs'
import {
  experimentRelativePath,
  experimentPaths,
  experimentSlug,
  layoutRelativePaths,
  runPaths,
  runPathsIn,
  runReference
} from './research-layout.mjs'
import { readMetricSeries, selectMetricValue } from './research-metric-events.mjs'
import { launchedElsewhere, resolveRunReference } from './research-run-manifest.mjs'
import { readIndexedRunManifest } from './research-run-index.mjs'
import { compareRecordedConditions } from './research-run-conditions.mjs'
import { readRunOutputSampleIds, runOutputsPath } from './research-run-outputs.mjs'
import {
  INACTIVE_STATES,
  MAX_RUNS,
  fileEvidence,
  finding,
  metricLabel,
  plural
} from './research-checks-common.mjs'
import * as checksCommon from './research-checks-common.mjs'
import * as checksRun from './research-checks-run.mjs'
import {
  codeOriginFindings,
  createRunCheckContext,
  noteCodeOrigin,
  runFindings
} from './research-checks-run.mjs'
import {
  cachedPart,
  inputSignatures,
  openCheckCache,
  rulesFingerprint,
  runInputs,
  saveCheckCache,
  storePart
} from './research-checks-cache.mjs'

export { RULE_CHECKS } from './research-checks-common.mjs'

const SEVERITY_ORDER = { fail: 0, warn: 1, info: 2 }
/** Runs whose input files are stat'ed at once. */
const INPUT_BATCH = 16
/** Runs between yields to the event loop, so a host's other work goes on during a big check. */
const YIELD_EVERY = 50
/** Progress is reported once this many Runs had to be checked again. */
const PROGRESS_AFTER = 100
const STEP_TOLERANCE = 0.1
const MAX_OUTPUTS_BYTES = 5 * 1024 * 1024
const MAX_CONFIG_BYTES = 1024 * 1024
const SAMPLE_EVIDENCE = 8
const CLAIM_CHECKS = {
  mismatch: 'claims.mismatch',
  'missing-evidence': 'claims.missing-evidence',
  stale: 'claims.stale'
}

async function readConfig(file) {
  const details = await lstat(file).catch(() => null)
  if (!details?.isFile() || details.size > MAX_CONFIG_BYTES) {
    return null
  }
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return null
  }
}

/** Sample IDs of a Run's outputs.jsonl, or null when absent or over the read limit. */
async function readSampleIds(run) {
  const details = await lstat(runOutputsPath(run.paths.run)).catch(() => null)
  // Why skip large files: a partial ID set would report samples that are not actually missing.
  if (!details?.isFile() || details.size > MAX_OUTPUTS_BYTES) {
    return null
  }
  return readRunOutputSampleIds(run.paths.run).catch(() => null)
}

async function loadRun(project, slug, id, runsFolder = null) {
  let paths
  try {
    paths = runsFolder ? runPathsIn(runsFolder, id) : runPaths(project, slug, id)
  } catch {
    return null
  }
  // Why the index: the catalog read just checked every run.json; reading each again cost a file
  // read per Run per check.
  const manifest = await readIndexedRunManifest(project, paths).catch(() => null)
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    return null
  }
  return {
    id,
    ref: runReference(slug, id),
    experiment: slug,
    paths,
    manifest,
    metrics: null,
    state: manifest.execution?.state ?? 'unknown'
  }
}

/** Reads the Run's metrics.jsonl once, when a rule needs it (a cached result does not). */
async function withMetrics(run) {
  run.metrics ??= await readMetricSeries(run.paths.metrics).catch((error) => ({
    error: error.message,
    series: []
  }))
  return run
}

function yieldToLoop() {
  return new Promise((resolve) => setImmediate(resolve))
}

let rulesKey = null
/**
 * What a cached result was computed with: the code of the rule modules and of the readers they
 * call here, so a new release never serves an old release's findings.
 */
function checkRulesFingerprint() {
  rulesKey ??= rulesFingerprint(
    [
      ...Object.values(checksCommon),
      ...Object.values(checksRun),
      comparisonFor,
      withoutSeeds,
      readConfig,
      readSampleIds,
      lastPrimaryPoint,
      conditionEvidence,
      metricEvidence,
      readMetricSeries,
      selectMetricValue,
      compareRecordedConditions,
      launchedElsewhere
    ].map((part) => (typeof part === 'function' ? String(part) : JSON.stringify(part)))
  )
  return rulesKey
}

function conditionEvidence(runs, items, onlyMissing) {
  return items.flatMap(({ field, values }) =>
    runs.flatMap((run, index) =>
      onlyMissing && values[index]
        ? []
        : [{ kind: 'manifest', run: run.ref, field, value: values[index] ?? null }]
    )
  )
}

function lastPrimaryPoint(run, metric) {
  const selected = selectMetricValue(run.metrics.series, {
    metric: metric.name,
    split: metric.split,
    select: 'last'
  })
  return selected.error || selected.step === null ? null : selected
}

function metricEvidence(run, metric, point) {
  return {
    kind: 'metric',
    run: run.ref,
    metric: metric.name,
    split: point.split,
    step: point.step,
    value: point.value
  }
}

/** The comparison of one Run with the Experiment's baseline. */
async function comparisonFor(project, slug, brief, run, baseline, baselineOutputs) {
  const findings = []
  const metric = brief.primaryMetric
  const pair = [run, baseline]
  const shared = { experiment: slug, target: run.ref, runs: [run.ref, baseline.ref] }
  const { differences, missing } = compareRecordedConditions(
    pair.map((item) => item.manifest),
    metric?.name ?? null
  )
  if (differences.length) {
    findings.push(
      finding('compare.condition-mismatch', {
        ...shared,
        text: `Not comparable with baseline ${baseline.ref}: ${differences.map((item) => item.name).join(', ')} ${differences.length === 1 ? 'differs' : 'differ'}`,
        evidence: conditionEvidence(pair, differences, false)
      })
    )
  } else if (missing.length) {
    findings.push(
      finding('compare.condition-unknown', {
        ...shared,
        text: `Comparability with baseline ${baseline.ref} is unknown: ${missing.map((item) => item.name).join(', ')} not recorded for both Runs`,
        evidence: conditionEvidence(pair, missing, true)
      })
    )
  }

  const point =
    metric && run.state !== 'running' && baseline.state !== 'running'
      ? lastPrimaryPoint(await withMetrics(run), metric)
      : null
  const basePoint = point ? lastPrimaryPoint(await withMetrics(baseline), metric) : null
  if (point && basePoint && basePoint.step !== 0) {
    const change = (point.step - basePoint.step) / Math.abs(basePoint.step)
    if (Math.abs(change) > STEP_TOLERANCE) {
      findings.push(
        finding('compare.step-mismatch', {
          ...shared,
          text: `${metricLabel(metric)} ends at step ${point.step}, baseline ${baseline.ref} at step ${basePoint.step} (${Math.round(Math.abs(change) * 100)}% ${change > 0 ? 'more' : 'less'} training)`,
          evidence: [
            metricEvidence(run, metric, point),
            metricEvidence(baseline, metric, basePoint)
          ]
        })
      )
    }
  }

  const theirs = await baselineOutputs()
  const outputs = theirs ? await readSampleIds(run) : null
  if (outputs) {
    const onlyBaseline = [...theirs].filter((id) => !outputs.has(id))
    const onlyRun = [...outputs].filter((id) => !theirs.has(id))
    if (onlyBaseline.length || onlyRun.length) {
      const samples = [
        ...onlyBaseline.map((sampleId) => ({ run: baseline.ref, sampleId })),
        ...onlyRun.map((sampleId) => ({ run: run.ref, sampleId }))
      ]
      findings.push(
        finding('output.sample-mismatch', {
          ...shared,
          samples: samples.map((item) => item.sampleId),
          text: `outputs.jsonl sample IDs differ from baseline ${baseline.ref}: ${onlyBaseline.length} only in the baseline, ${onlyRun.length} only in this Run (${outputs.size} vs ${theirs.size})`,
          evidence: [
            fileEvidence(project, runOutputsPath(run.paths.run)),
            fileEvidence(project, runOutputsPath(baseline.paths.run)),
            ...samples.slice(0, SAMPLE_EVIDENCE).map((item) => ({ kind: 'sample', ...item }))
          ]
        })
      )
    }
  }
  return findings
}

function withoutSeeds(value) {
  if (Array.isArray(value)) {
    return value.map(withoutSeeds)
  }
  if (!value || typeof value !== 'object') {
    return value
  }
  return Object.fromEntries(
    Object.keys(value)
      .filter((key) => !/^(?:.*\.)?seed$/iu.test(key))
      .sort()
      .map((key) => [key, withoutSeeds(value[key])])
  )
}

async function seedFindings(project, slug, brief, runs, scope) {
  const groups = new Map()
  for (const run of runs) {
    if (INACTIVE_STATES.has(run.state)) {
      continue
    }
    const signature = scope.inputs.get(run).config
    let key = cachedPart(scope.cache, run.id, 'seed', signature)
    if (key === undefined) {
      const config = await readConfig(run.paths.config)
      key = config === null ? null : JSON.stringify(withoutSeeds(config))
      storePart(scope.cache, run.id, 'seed', signature, key)
    }
    if (key === null) {
      continue
    }
    const group = groups.get(key) ?? []
    group.push(run)
    groups.set(key, group)
  }
  return [...groups.values()]
    .filter((group) => group.length < brief.minSeeds)
    .map((group) =>
      finding('stats.too-few-seeds', {
        experiment: slug,
        target: group[0].ref,
        runs: group.map((run) => run.ref),
        text: `${plural(group.length, 'Run')} with this config apart from the seed; the brief asks for ${brief.minSeeds}`,
        evidence: group.slice(0, MAX_RUNS).map((run) => fileEvidence(project, run.paths.config))
      })
    )
}

function baselineMissing(project, slug, text) {
  return finding('compare.baseline-missing', {
    experiment: slug,
    target: slug,
    text,
    evidence: [
      { kind: 'file', path: `${experimentRelativePath(project, slug)}/experiment.json`, line: null }
    ]
  })
}

/**
 * Runs whose own findings can name `target`: itself, and an earlier failed attempt it
 * superseded (`run.superseded` lists both). Null checks every Run.
 */
function ownScope(runs, context, target) {
  if (!target) {
    return null
  }
  return new Set(
    runs
      .filter(
        (run) =>
          run.ref === target.ref || context.attempts.get(run.ref)?.succeededLater === target.ref
      )
      .map((run) => run.ref)
  )
}

/** Each Run's own findings, from the cache while none of its inputs changed. */
async function ownFindings(project, runs, brief, context, scope) {
  const primary = JSON.stringify(brief?.primaryMetric ?? null)
  const only = ownScope(runs, context, scope.target)
  const findings = []
  let done = 0
  for (const run of runs) {
    await noteCodeOrigin(context, run)
    done += 1
    if (done % YIELD_EVERY === 0) {
      await yieldToLoop()
      scope.progress(done, runs.length)
    }
    if (only && !only.has(run.ref)) {
      continue
    }
    const inputs = scope.inputs.get(run)
    // Why not a running Run: its findings depend on the clock and on whether its process lives.
    const key =
      run.state === 'running'
        ? null
        : [
            inputs.manifest,
            inputs.metrics,
            inputs.log,
            inputs.config,
            primary,
            context.attempts.get(run.ref)?.succeededLater ?? '',
            launchedElsewhere(run.manifest) ?? ''
          ].join('|')
    let own = key === null ? undefined : cachedPart(scope.cache, run.id, 'own', key)
    if (own === undefined) {
      own = await runFindings(project, await withMetrics(run), brief, context)
      scope.computed += 1
      if (key !== null) {
        storePart(scope.cache, run.id, 'own', key, own)
      }
    }
    findings.push(...own)
  }
  return findings
}

async function baselineFindings(project, slug, brief, runs, scope) {
  const resolved = await resolveRunReference(project, brief.baseline).catch(() => null)
  const baseline = resolved
    ? (runs.find((run) => run.ref === resolved.ref) ??
      (await loadRun(project, resolved.experiment, resolved.runId)))
    : null
  if (!baseline) {
    return [
      baselineMissing(
        project,
        slug,
        resolved
          ? `The run.json of baseline ${brief.baseline} cannot be read`
          : `Baseline ${brief.baseline} is not a Run in ${layoutRelativePaths(project).catalog}`
      )
    ]
  }
  const theirs = scope.inputs.get(baseline) ?? (await inputSignatures(project, baseline))
  const primary = JSON.stringify(brief.primaryMetric ?? null)
  let sampleIds = null
  const baselineOutputs = () => (sampleIds ??= readSampleIds(baseline))
  // Why every Run when the target is the baseline: each comparison names it.
  const all = !scope.target || scope.target.ref === baseline.ref
  const findings = []
  for (const run of runs) {
    if (run.ref === baseline.ref || INACTIVE_STATES.has(run.state)) {
      continue
    }
    if (!all && run.ref !== scope.target.ref) {
      continue
    }
    const ours = scope.inputs.get(run)
    const key = [
      ours.manifest,
      ours.metrics,
      ours.outputs,
      baseline.ref,
      theirs.manifest,
      theirs.metrics,
      theirs.outputs,
      primary
    ].join('|')
    let found = cachedPart(scope.cache, run.id, 'compare', key)
    if (found === undefined) {
      found = await comparisonFor(project, slug, brief, run, baseline, baselineOutputs)
      storePart(scope.cache, run.id, 'compare', key, found)
    }
    findings.push(...found)
  }
  return findings
}

async function experimentFindings(project, group, runs, scope) {
  const slug = group.slug
  const brief = await readExperimentBrief(project, slug).catch(() => null)
  const context = createRunCheckContext(project, runs)
  scope.inputs = new Map()
  for (let start = 0; start < runs.length; start += INPUT_BATCH) {
    const batch = runs.slice(start, start + INPUT_BATCH)
    const signatures = await Promise.all(
      batch.map((run) => runInputs(scope.cache, run, { reuseWithinMs: scope.reuseWithinMs }))
    )
    batch.forEach((run, index) => scope.inputs.set(run, signatures[index]))
  }
  const findings = await ownFindings(project, runs, brief, context, scope)
  findings.push(...codeOriginFindings(slug, context))
  if (!brief) {
    return findings
  }
  if (runs.length && brief.baseline) {
    findings.push(...(await baselineFindings(project, slug, brief, runs, scope)))
  } else if (runs.length) {
    findings.push(
      baselineMissing(project, slug, 'The brief names no baseline Run to compare against')
    )
  }
  if (brief.minSeeds !== null) {
    findings.push(...(await seedFindings(project, slug, brief, runs, scope)))
  }
  return findings
}

function runExperiment(reference) {
  return reference.includes('/') ? reference.split('/')[0] : null
}

async function claimFindings(project, slugs, target) {
  if (!(await readClaimsLedger(project).catch(() => null))) {
    return []
  }
  // Why only the citing claims for one Run: a claim finding names the Runs its evidence cites.
  const audit = await auditClaims(project, { citing: target?.ref ?? null }).catch(() => null)
  const findings = []
  for (const claim of audit?.claims ?? []) {
    const check = CLAIM_CHECKS[claim.status]
    if (!check) {
      continue
    }
    // Why per Experiment: each Experiment keeps its own finding statuses.
    for (const slug of new Set(claim.evidence.map((item) => runExperiment(item.run)))) {
      if (!slugs.has(slug)) {
        continue
      }
      const evidence = claim.evidence.filter((item) => runExperiment(item.run) === slug)
      findings.push(
        finding(check, {
          experiment: slug,
          target: `claim:${claim.id}`,
          runs: [...new Set(evidence.map((item) => item.run))],
          text: `Claim ${claim.id} "${claim.text}": ${claim.reasons.join('; ') || claim.status}`,
          evidence: [
            { kind: 'claim', claim: claim.id },
            ...evidence.map((item) => ({
              kind: 'metric',
              run: item.run,
              metric: item.metric,
              split: item.split ?? null,
              step: item.step ?? null,
              value: item.currentValue ?? null
            }))
          ]
        })
      )
    }
  }
  return findings
}

/**
 * Rule checks over a project's research records; every finding starts open. A `run` keeps only
 * findings that name it, including those of the `experiment` whose baseline it is, and computes
 * only those. Each Run's results are cached by its files' stats (research-checks-cache.mjs), so a
 * repeated check reads only the Runs that changed. `reuseInputsWithinMs` lets a poll skip the
 * stats of finished Runs checked that recently in this process; `onProgress(done, total)` hears
 * about a check that recomputes many Runs.
 */
export function runChecks(projectPath, options = {}) {
  // Why one catalog read: resolving the Run, its baseline and the Experiment read it each time.
  return withCatalogSnapshot(() => checksOf(projectPath, options))
}

async function checksOf(
  projectPath,
  { experiment = null, run = null, reuseInputsWithinMs = 0, onProgress = null }
) {
  const project = await realpath(projectPath)
  const checkedAt = new Date().toISOString()
  const catalog = await readCatalogView(project)
  const scope = experiment ? experimentSlug(experiment) : null
  // Why: inside one Experiment a bare Run ID is unambiguous even when other Experiments reuse it.
  const reference = run && scope && !run.includes('/') ? runReference(scope, run) : run
  const target = reference ? await resolveRunReference(project, reference) : null
  const selected = scope ?? target?.experiment ?? null
  if (selected && !catalog.experiments.some((group) => group.slug === selected)) {
    throw new HarnessError(
      'experiment_not_found',
      `Experiment ${selected} is not in ${layoutRelativePaths(project).catalog}`
    )
  }
  const slugs = new Set()
  const findings = []
  for (const group of catalog.experiments) {
    if (selected && group.slug !== selected) {
      continue
    }
    slugs.add(group.slug)
    const runs = []
    const runsFolder = experimentPaths(project, group.slug).runs
    for (const entry of group.runs ?? []) {
      const loaded = await loadRun(project, group.slug, entry.id, runsFolder)
      if (loaded) {
        runs.push(loaded)
      }
    }
    const cache = await openCheckCache(project, group.slug, checkRulesFingerprint())
    const experimentScope = {
      target,
      cache,
      reuseWithinMs: reuseInputsWithinMs,
      computed: 0,
      progress: (done, total) => {
        if (onProgress && experimentScope.computed >= PROGRESS_AFTER) {
          onProgress({ experiment: group.slug, done, total })
        }
      }
    }
    findings.push(...(await experimentFindings(project, group, runs, experimentScope)))
    await saveCheckCache(cache, new Set(runs.map((item) => item.id)))
  }
  findings.push(...(await claimFindings(project, slugs, target)))
  const shown = target ? findings.filter((item) => item.runs.includes(target.ref)) : findings
  return {
    checkedAt,
    findings: shown
      .map((item) => ({ ...item, createdAt: checkedAt }))
      .sort((left, right) => SEVERITY_ORDER[left.severity] - SEVERITY_ORDER[right.severity])
  }
}
