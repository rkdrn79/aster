import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { translate } from '@/i18n/i18n'
import type { ResearchRunSort } from './research-run-list-sort'
import { RUN_SORTS, runSortOf } from './research-run-list-view'
import {
  RUN_STATUS_FILTERS,
  sortLabel,
  sortWord,
  statusFilterLabel
} from './research-run-list-text'

/** Status and order for the Runs list, behind one button so the Runs start right below the search. */
export function ResearchRunListFilter({
  status: statusFilter,
  onStatusChange: setStatusFilter,
  sort,
  onSortChange: setSort,
  hasPrimary
}: {
  status: string
  onStatusChange: (status: string) => void
  sort: ResearchRunSort
  onSortChange: (sort: ResearchRunSort) => void
  /** Some Run has a primary metric, so ordering by it makes sense. */
  hasPrimary: boolean
}): React.JSX.Element {
  const filtered = statusFilter !== 'all' || sort !== 'newest'
  const filterTitle = translate('research.runs.filter', 'Filter and sort Runs')
  const filterLabel = [
    statusFilter !== 'all' ? statusFilterLabel(statusFilter) : null,
    sort !== 'newest'
      ? translate('research.runs.sortedBy', 'sorted by {{order}}', { order: sortWord(sort) })
      : null
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="icon-sm"
          variant={filtered ? 'secondary' : 'ghost'}
          aria-label={filtered ? `${filterTitle} (${filterLabel})` : filterTitle}
          title={filtered ? `${filterTitle} · ${filterLabel}` : filterTitle}
          className="relative shrink-0"
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          {filtered ? (
            <span
              aria-hidden
              className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-foreground"
            />
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60">
        <div className="space-y-3">
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {translate('research.runs.filterStatus', 'Status')}
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger
                aria-label={translate(
                  'research.runs.filterByStatus',
                  'Filter Runs by recorded status'
                )}
                size="sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RUN_STATUS_FILTERS.map((value) => (
                  <SelectItem key={value} value={value}>
                    {statusFilterLabel(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5 text-xs text-muted-foreground">
            {translate('research.runs.filterOrder', 'Order')}
            <Select value={sort} onValueChange={(value) => setSort(runSortOf(value))}>
              <SelectTrigger
                aria-label={translate('research.runs.sortLabel', 'Sort Runs')}
                size="sm"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RUN_SORTS.filter((value) => value !== 'metric' || hasPrimary).map((value) => (
                  <SelectItem key={value} value={value}>
                    {sortLabel(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        </div>
      </PopoverContent>
    </Popover>
  )
}
