import { Settings } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import type { SettingsNavSection } from '@/lib/settings-navigation-types'
import { getSearchBestMatchSection } from './settings-navigation-foundations'

function section(id: string): SettingsNavSection {
  return {
    id,
    title: id,
    description: '',
    icon: Settings,
    searchEntries: [],
    group: 'general'
  }
}

describe('settings search best match', () => {
  // Ranked as the search ranks them: Agents holds "Token saving", Research UI only mentions it.
  const ranked = [section('agents'), section('research')]

  it('moves a new search to its best match when another matching pane is open', () => {
    expect(getSearchBestMatchSection('token saving', ranked, 'research')?.id).toBe('agents')
  })

  it('stays put when the best match is already open', () => {
    expect(getSearchBestMatchSection('token saving', ranked, 'agents')).toBeUndefined()
  })

  it('does nothing without a query or a match', () => {
    expect(getSearchBestMatchSection('   ', ranked, 'research')).toBeUndefined()
    expect(getSearchBestMatchSection('nothing', [], 'research')).toBeUndefined()
  })
})
