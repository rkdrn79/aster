import type { editor } from 'monaco-editor'

/** An editor narrower than this scrolls sideways: wrapped, code breaks every few characters. */
export const NARROW_EDITOR_WIDTH_PX = 360

export function buildFileEditorWordWrapOptions(
  editorWordWrap: boolean | undefined,
  narrow = false
): Pick<editor.IStandaloneEditorConstructionOptions, 'wordWrap'> {
  // Why: profiles saved before this preference existed must retain Orca's previous wrapped default.
  // Why narrow: a column of a few characters is unreadable wrapped, so it scrolls sideways instead.
  return { wordWrap: editorWordWrap === false || narrow ? 'off' : 'on' }
}
