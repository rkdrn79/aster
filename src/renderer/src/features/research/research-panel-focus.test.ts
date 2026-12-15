// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  exitResearchPanelFocus,
  isPanelFocusChord,
  keyBelongsToTarget,
  toggleResearchPanelFocus,
  useResearchPanelFocus
} from './research-panel-focus'

beforeEach(() => {
  useResearchPanelFocus.setState({ focused: null })
})
afterEach(() => {
  document.body.innerHTML = ''
})

it('toggles one panel per project and leaves on exit', () => {
  toggleResearchPanelFocus('project-a', 'panel-1')
  expect(useResearchPanelFocus.getState().focused).toEqual({
    projectKey: 'project-a',
    panelId: 'panel-1'
  })
  toggleResearchPanelFocus('project-a', 'panel-2')
  expect(useResearchPanelFocus.getState().focused?.panelId).toBe('panel-2')
  toggleResearchPanelFocus('project-a', 'panel-2')
  expect(useResearchPanelFocus.getState().focused).toBeNull()
  toggleResearchPanelFocus('project-a', 'panel-1')
  exitResearchPanelFocus()
  expect(useResearchPanelFocus.getState().focused).toBeNull()
})

it('reads ⌘. on a Mac and Ctrl+. elsewhere, with no other modifier', () => {
  const key = (init: KeyboardEventInit): KeyboardEvent =>
    new KeyboardEvent('keydown', { code: 'Period', ...init })
  expect(isPanelFocusChord(key({ metaKey: true }), true)).toBe(true)
  expect(isPanelFocusChord(key({ ctrlKey: true }), true)).toBe(false)
  expect(isPanelFocusChord(key({ ctrlKey: true }), false)).toBe(true)
  expect(isPanelFocusChord(key({ metaKey: true, shiftKey: true }), true)).toBe(false)
})

it('leaves Esc to a field, an editor, a canvas or an open menu', () => {
  // The event's target is set once it is dispatched at the element.
  const press = (target: Element): KeyboardEvent => {
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    target.dispatchEvent(event)
    return event
  }
  const input = document.createElement('input')
  const editor = document.createElement('div')
  editor.className = 'monaco-editor'
  const inside = document.createElement('span')
  editor.append(inside)
  const plain = document.createElement('button')
  document.body.append(input, editor, plain)
  expect(keyBelongsToTarget(press(input))).toBe(true)
  expect(keyBelongsToTarget(press(inside))).toBe(true)
  expect(keyBelongsToTarget(press(plain))).toBe(false)
  const menu = document.createElement('div')
  menu.setAttribute('role', 'menu')
  menu.setAttribute('data-state', 'open')
  document.body.append(menu)
  expect(keyBelongsToTarget(press(plain))).toBe(true)
})
