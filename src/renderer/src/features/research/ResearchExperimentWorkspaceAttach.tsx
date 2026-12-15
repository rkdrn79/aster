import { useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { translate } from '@/i18n/i18n'
import type {
  ExperimentRecord,
  ResearchRunRecord
} from '../../../../shared/research/research-records'
import { useResearchRecords } from './research-records-store'
import { ResearchCsvMapping } from './ResearchCsvMapping'
import type { useResearchAttachRun } from './use-research-attach-run'
import {
  readProjectCatalog,
  unlinkedCatalogRuns,
  type ProjectCatalog
} from './research-project-catalog'
import { researchRunStatusLabel } from './research-run-status-label'
import { researchErrorText } from './research-error-text'
import { cn } from '@/lib/utils'
import { RAISED_CARD } from './research-surface-classes'

export type ResearchAttachRunState = ReturnType<typeof useResearchAttachRun>

function CatalogPicker({
  experiment,
  runs,
  attach,
  catalog,
  onClose
}: {
  experiment: ExperimentRecord
  runs: ResearchRunRecord[]
  attach: ResearchAttachRunState
  catalog: ProjectCatalog
  onClose: () => void
}): React.JSX.Element {
  const choices = unlinkedCatalogRuns(catalog, experiment, runs)
  return (
    <section
      className="space-y-2 pt-1"
      aria-label={translate(
        'research.experimentWorkspace.attach.unattached',
        'Unattached project runs'
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">
          {translate(
            'research.experimentWorkspace.attach.notYetAttached',
            'Runs in this project not yet attached'
          )}
        </h3>
        <Button size="xs" variant="ghost" onClick={onClose}>
          {translate('research.experimentWorkspace.attach.close', 'Close')}
        </Button>
      </div>
      {choices.length ? (
        <div className="scrollbar-sleek max-h-52 space-y-1 overflow-auto">
          {choices.map((run) => (
            <button
              type="button"
              key={`${run.experimentName}:${run.id}`}
              className="block w-full rounded-md px-3 py-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              onClick={() => {
                attach.prefillFromCatalog(run)
                onClose()
              }}
            >
              <span className="block text-sm font-medium">{run.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {run.experimentName} · {run.metrics}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          {translate(
            'research.experimentWorkspace.attach.allAttached',
            'Every run here is already attached'
          )}
        </p>
      )}
    </section>
  )
}

/** Attach a metrics file (and optional log, config, run.json, outputs) as a Run. */
export function ResearchExperimentWorkspaceAttach({
  experiment,
  runs,
  attach,
  saving
}: {
  experiment: ExperimentRecord
  runs: ResearchRunRecord[]
  attach: ResearchAttachRunState
  saving: boolean
}): React.JSX.Element {
  const [catalog, setCatalog] = useState<{ owner: string; catalog: ProjectCatalog } | null>(null)
  const [catalogLoading, setCatalogLoading] = useState(false)
  const [catalogError, setCatalogError] = useState<{ owner: string; message: string } | null>(null)
  const { preview, format } = attach

  async function loadCatalog(): Promise<void> {
    if (catalogLoading) {
      return
    }
    const owner = experiment.id
    setCatalogLoading(true)
    setCatalogError(null)
    setCatalog(null)
    try {
      const loaded = await readProjectCatalog(experiment)
      if (useResearchRecords.getState().document?.selectedExperimentId === owner) {
        setCatalog({ owner, catalog: loaded })
      }
    } catch (cause) {
      if (useResearchRecords.getState().document?.selectedExperimentId === owner) {
        setCatalogError({
          owner,
          message: translate(
            'research.experimentWorkspace.attach.catalogFailed',
            "Could not read this project's runs. {{reason}}",
            { reason: researchErrorText(cause) }
          )
        })
      }
    } finally {
      setCatalogLoading(false)
    }
  }

  const resetPreview = (): void => {
    attach.setPreview(null)
    attach.setManifestPreview(null)
  }

  return (
    <div className={cn(RAISED_CARD, 'space-y-3 p-4')}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-medium">
          {translate('research.experimentWorkspace.attach.title', 'Attach a run')}
        </h2>
        <div className="flex items-center gap-1">
          {experiment.hostId === 'local' ? (
            <Button
              variant="ghost"
              size="xs"
              disabled={catalogLoading}
              onClick={() => void loadCatalog()}
            >
              <FolderOpen aria-hidden />
              {catalogLoading
                ? translate('research.experimentWorkspace.attach.reading', 'Reading…')
                : translate(
                    'research.experimentWorkspace.attach.pickFromProject',
                    'Pick from project'
                  )}
            </Button>
          ) : null}
          <Button variant="ghost" size="xs" onClick={attach.toggleAttachForm}>
            {translate('common.cancel', 'Cancel')}
          </Button>
        </div>
      </div>
      {catalogError?.owner === experiment.id ? (
        <p role="alert" className="text-sm text-destructive">
          {catalogError.message}
        </p>
      ) : null}
      {catalog?.owner === experiment.id ? (
        <CatalogPicker
          experiment={experiment}
          runs={runs}
          attach={attach}
          catalog={catalog.catalog}
          onClose={() => setCatalog(null)}
        />
      ) : null}
      <Input
        value={attach.name}
        onChange={(event) => {
          attach.setName(event.target.value)
          resetPreview()
        }}
        placeholder={translate('research.experimentWorkspace.attach.runName', 'Run name')}
        aria-label={translate('research.experimentWorkspace.attach.runName', 'Run name')}
      />
      <div className="flex flex-wrap gap-2">
        <Input
          value={attach.sourcePath}
          onChange={(event) => {
            attach.setSourcePath(event.target.value)
            resetPreview()
            attach.setPreviewError(null)
            attach.setCsvXColumn(undefined)
            attach.setCsvMetricColumns(undefined)
          }}
          className="min-w-52 flex-1"
          placeholder={translate(
            'research.experimentWorkspace.attach.metricsFile',
            'Metrics file (.jsonl or .csv)'
          )}
          aria-label={translate(
            'research.experimentWorkspace.attach.metricsFilePath',
            'Metrics file path'
          )}
        />
        {experiment.hostId === 'local' ? (
          <Button
            variant="outline"
            size="sm"
            disabled={attach.choosingSource}
            onClick={() => void attach.chooseLocalMetricsFile()}
          >
            {attach.choosingSource
              ? translate('research.experimentWorkspace.attach.choosing', 'Choosing…')
              : translate(
                  'research.experimentWorkspace.attach.chooseLocalFile',
                  'Choose local file'
                )}
          </Button>
        ) : null}
      </div>
      <div className="@container">
        <div className="grid gap-2 @md:grid-cols-2">
          <Input
            value={attach.logPath}
            onChange={(event) => {
              attach.setLogPath(event.target.value)
              attach.setPreview(null)
            }}
            placeholder={translate(
              'research.experimentWorkspace.attach.logFile',
              'Log file (optional)'
            )}
            aria-label={translate(
              'research.experimentWorkspace.attach.logFilePath',
              'Log file path'
            )}
          />
          <Input
            value={attach.configPath}
            onChange={(event) => {
              attach.setConfigPath(event.target.value)
              attach.setPreview(null)
            }}
            placeholder={translate(
              'research.experimentWorkspace.attach.configFile',
              'Config file (optional)'
            )}
            aria-label={translate(
              'research.experimentWorkspace.attach.configFilePath',
              'Config file path'
            )}
          />
        </div>
      </div>
      <Input
        value={attach.manifestPath}
        onChange={(event) => {
          attach.setManifestPath(event.target.value)
          resetPreview()
        }}
        placeholder={translate(
          'research.experimentWorkspace.attach.manifestFile',
          'run.json (optional)'
        )}
        aria-label={translate(
          'research.experimentWorkspace.attach.manifestPath',
          'Run manifest path'
        )}
      />
      <Input
        value={attach.outputsPath}
        onChange={(event) => {
          attach.setOutputsPath(event.target.value)
          attach.setPreview(null)
        }}
        placeholder={translate(
          'research.experimentWorkspace.attach.outputsFile',
          'Sample outputs .jsonl (optional)'
        )}
        aria-label={translate(
          'research.experimentWorkspace.attach.outputsPath',
          'Model outputs JSONL path'
        )}
      />
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!attach.name.trim() || !attach.sourcePath.trim() || attach.previewing}
          onClick={() => void attach.inspectCandidate()}
        >
          {attach.previewing
            ? translate('research.experimentWorkspace.attach.reading', 'Reading…')
            : translate('research.experimentWorkspace.attach.previewSource', 'Preview source')}
        </Button>
        <Button
          size="sm"
          disabled={
            !preview ||
            (format === 'csv' && !preview.csvSelectedMetricColumns.length) ||
            attach.previewIdentity !== attach.inputIdentity ||
            saving
          }
          onClick={() => void attach.attach()}
        >
          {translate('research.experimentWorkspace.attach.submit', 'Attach')}
        </Button>
      </div>
      {preview ? (
        <p className="text-xs text-muted-foreground">
          {[
            translate(
              'research.experimentWorkspace.attach.numericValues',
              '{{total}} numeric values',
              { total: preview.events.length }
            ),
            preview.metrics.join(', ') ||
              translate('research.experimentWorkspace.attach.noMetrics', 'no metrics'),
            translate('research.experimentWorkspace.attach.xAxis', 'x-axis: {{label}}', {
              label: preview.xLabel
            }),
            preview.errorRows
              ? translate(
                  'research.experimentWorkspace.attach.unreadableRows',
                  '{{total}} unreadable rows',
                  { total: preview.errorRows }
                )
              : null,
            preview.incompleteLastLine
              ? translate(
                  'research.experimentWorkspace.attach.lastLineIncomplete',
                  'last line incomplete'
                )
              : null,
            attach.manifestPreview
              ? translate('research.experimentWorkspace.attach.manifestMatches', 'run.json matches')
              : null
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ) : null}
      {format === 'csv' && preview?.csvColumns ? (
        <ResearchCsvMapping
          columns={preview.csvColumns}
          selectedX={
            attach.csvXColumn === undefined ? preview.csvSelectedXColumn : attach.csvXColumn
          }
          selectedMetrics={attach.csvMetricColumns ?? preview.csvSelectedMetricColumns}
          onXChange={(column) => {
            attach.setCsvXColumn(column)
            attach.setCsvMetricColumns((current) =>
              (current ?? preview.csvSelectedMetricColumns).filter((name) => name !== column)
            )
          }}
          onMetricsChange={(column, included) =>
            attach.setCsvMetricColumns((current) => {
              const selected = current ?? preview.csvSelectedMetricColumns
              return included
                ? [...new Set([...selected, column])]
                : selected.filter((name) => name !== column)
            })
          }
        />
      ) : null}
      {preview && attach.previewIdentity !== attach.inputIdentity ? (
        <p className="text-xs text-muted-foreground">
          {translate(
            'research.experimentWorkspace.attach.previewAgain',
            'Preview again to apply these columns'
          )}
        </p>
      ) : null}
      {attach.manifestPreview ? (
        <p className="text-xs text-muted-foreground">
          {translate(
            'research.experimentWorkspace.attach.manifestSummary',
            'run.json: {{status}} · dataset {{dataset}}',
            {
              status: researchRunStatusLabel(attach.manifestPreview.execution?.state ?? 'unknown'),
              dataset:
                attach.manifestPreview.evaluation?.datasetId ??
                translate('research.experimentWorkspace.attach.unknownDataset', 'unknown')
            }
          )}
        </p>
      ) : null}
      {attach.previewError ? (
        <p role="alert" className="text-sm text-destructive">
          {attach.previewError}
        </p>
      ) : null}
    </div>
  )
}
