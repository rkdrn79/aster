import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useResearchHomeProjects } from './research-home-projects'
import { SECTION_TITLE } from './research-surface-classes'
import { ResearchTokenUsageProject } from './ResearchTokenUsageProject'
import {
  TOKEN_USAGE_PROJECTS_SHOWN,
  useResearchTokenUsage,
  type TokenUsagePeriod
} from './research-token-usage-read'

/**
 * What the Claude Code sessions of each open project spent, read from their transcripts on the
 * project's host. Read when shown and on Refresh; never polled.
 */
export function ResearchTokenUsageSection(): React.JSX.Element {
  const allProjects = useResearchHomeProjects()
  const openProjects = useMemo(
    () => allProjects.filter((project) => project.workspaces.length),
    [allProjects]
  )
  const projects = useMemo(() => openProjects.slice(0, TOKEN_USAGE_PROJECTS_SHOWN), [openProjects])
  const [period, setPeriod] = useState<TokenUsagePeriod>('7d')
  const { reads, refreshing, refresh } = useResearchTokenUsage(projects, period)
  return (
    <section className="space-y-3" aria-label="Token use">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <h2 className={SECTION_TITLE}>Token use</h2>
          <p className="text-xs text-muted-foreground">
            What Claude Code sessions in each project spent, from their transcripts on the project’s
            host. Sessions count toward the Runs they launched.
          </p>
        </div>
        <ToggleGroup
          type="single"
          variant="outline"
          size="xs"
          value={period}
          onValueChange={(value) => value && setPeriod(value === 'all' ? 'all' : '7d')}
          aria-label="Token use period"
        >
          <ToggleGroupItem value="7d">7 days</ToggleGroupItem>
          <ToggleGroupItem value="all">All</ToggleGroupItem>
        </ToggleGroup>
        <Button variant="outline" size="sm" onClick={refresh} disabled={refreshing}>
          {refreshing ? 'Reading…' : 'Refresh'}
        </Button>
      </header>
      {projects.length ? (
        <div className="space-y-4">
          {projects.map((project) => (
            <ResearchTokenUsageProject
              key={project.key}
              project={project}
              read={reads[project.key]}
            />
          ))}
          {openProjects.length > projects.length ? (
            <p className="text-xs text-muted-foreground">
              Showing your {projects.length} most recent projects. Run{' '}
              <span className="font-mono">aster research tokens</span> in another project for its
              numbers.
            </p>
          ) : null}
        </div>
      ) : (
        <p className="rounded-xl bg-muted/60 px-5 py-4 text-sm text-muted-foreground dark:bg-muted/45">
          Open a project to see what its agent sessions spend.
        </p>
      )}
    </section>
  )
}
