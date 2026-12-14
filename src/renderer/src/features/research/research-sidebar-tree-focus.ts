/** Moves the keyboard to a row of the tree by its id. */
export function focusTreeRow(root: HTMLElement | null, id: string): void {
  for (const element of root?.querySelectorAll<HTMLElement>('[data-tree-id]') ?? []) {
    if (element.dataset.treeId === id) {
      element.focus()
      return
    }
  }
}

/** Puts the caret in the text field a row carries (the Experiment search). */
export function focusTreeRowInput(root: HTMLElement | null, id: string): void {
  for (const element of root?.querySelectorAll<HTMLElement>('[data-tree-id]') ?? []) {
    if (element.dataset.treeId === id) {
      element.querySelector<HTMLInputElement>('input')?.focus()
      return
    }
  }
}
