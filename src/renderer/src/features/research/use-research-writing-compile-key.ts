import { useEffect, useRef, type RefObject } from 'react'
import { keybindingMatchesAction } from '../../../../shared/keybindings'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/app-keyboard-router'
import { getShortcutPlatform } from '@/lib/shortcut-platform'
import { useAppStore } from '@/store'

/** The Writing page or panel an element belongs to. */
export const RESEARCH_WRITING_ROOT_ATTRIBUTE = 'data-research-writing'

/**
 * The compile chord (⌘⌥B, as the person bound it) builds the paper while the keyboard is anywhere
 * in this Writing page or panel (the TeX editor, the outline, its chat), or nothing has focus and
 * the last click was in it (the PDF). Another Writing (a second project side) answers its own.
 */
export function useResearchWritingCompileKey(
  anchorRef: RefObject<HTMLElement | null>,
  compile: () => void
): void {
  const compileRef = useRef(compile)
  useEffect(() => {
    compileRef.current = compile
  })
  useEffect(() => {
    // Why: a click on the PDF (a canvas) focuses nothing, so the key then comes from the body.
    let pointerInside = false
    const onPointerDown = (event: PointerEvent): void => {
      const root = anchorRef.current?.closest(`[${RESEARCH_WRITING_ROOT_ATTRIBUTE}]`)
      pointerInside = Boolean(root && event.target instanceof Node && root.contains(event.target))
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.defaultPrevented || event.isComposing) {
        return
      }
      const root = anchorRef.current?.closest(`[${RESEARCH_WRITING_ROOT_ATTRIBUTE}]`)
      const target = event.target instanceof Node ? event.target : null
      const fromBody = target === document.body || target === document.documentElement
      if (
        !root ||
        !target ||
        !(root.contains(target) || (fromBody && pointerInside)) ||
        !keybindingMatchesAction(
          'research.writing.compile',
          event,
          getShortcutPlatform(),
          useAppStore.getState().keybindings,
          { context: 'app' }
        )
      ) {
        return
      }
      event.preventDefault()
      // Why once per press: a held chord would queue a build per repeat.
      if (!event.repeat) {
        compileRef.current()
      }
    }
    window.addEventListener('pointerdown', onPointerDown, { capture: true })
    addAppKeyListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, { capture: true })
      removeAppKeyListener('keydown', onKeyDown)
    }
  }, [anchorRef])
}
