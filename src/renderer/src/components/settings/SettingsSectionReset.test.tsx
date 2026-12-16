// @vitest-environment happy-dom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../../../shared/constants'
import { useAppStore } from '@/store'
import { SettingsSectionReset } from './SettingsSectionReset'

const toastSuccess = vi.hoisted(() => vi.fn())
vi.mock('sonner', () => ({ toast: { success: toastSuccess, error: vi.fn() } }))

const defaults = getDefaultSettings('~')
const updateSettings = vi.fn().mockResolvedValue(undefined)
const initial = useAppStore.getState()

beforeEach(() => {
  useAppStore.setState({ settings: defaults, updateSettings })
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  useAppStore.setState({ settings: initial.settings, updateSettings: initial.updateSettings })
})

describe('SettingsSectionReset', () => {
  it('shows nothing while the section holds only defaults', () => {
    render(<SettingsSectionReset sectionId="agents" title="Agents" />)
    expect(screen.queryByRole('button', { name: 'Reset to defaults' })).toBeNull()
  })

  it('shows nothing for a section it has no list for', () => {
    useAppStore.setState({ settings: { ...defaults, promptCacheTimerEnabled: true } })
    render(<SettingsSectionReset sectionId="appearance" title="Appearance" />)
    expect(screen.queryByRole('button', { name: 'Reset to defaults' })).toBeNull()
  })

  it('asks first, names what changes, then resets and offers Undo', async () => {
    useAppStore.setState({
      settings: { ...defaults, promptCacheTimerEnabled: true, tabAutoGenerateTitle: true }
    })
    render(<SettingsSectionReset sectionId="agents" title="Agents" />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    expect(await screen.findByText('Reset Agents to defaults?')).toBeInTheDocument()
    expect(screen.getByText(/Prompt cache timer and Auto-generate tab titles/)).toBeInTheDocument()
    expect(updateSettings).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await waitFor(() => expect(updateSettings).toHaveBeenCalledOnce())
    expect(updateSettings).toHaveBeenLastCalledWith({
      promptCacheTimerEnabled: false,
      promptCacheTtlMs: 300_000,
      tabAutoGenerateTitle: false
    })
    const [message, options] = toastSuccess.mock.calls[0]
    expect(message).toBe('Agents is back to its defaults')
    options.action.onClick()
    await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(2))
    expect(updateSettings).toHaveBeenLastCalledWith({
      promptCacheTimerEnabled: true,
      promptCacheTtlMs: 300_000,
      tabAutoGenerateTitle: true
    })
  })

  it('changes nothing when the question is cancelled', async () => {
    useAppStore.setState({ settings: { ...defaults, agentStatusHooksEnabled: false } })
    render(<SettingsSectionReset sectionId="agents" title="Agents" />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(updateSettings).not.toHaveBeenCalled()
    expect(toastSuccess).not.toHaveBeenCalled()
  })
})
