import { createContext, useContext } from 'react'

/**
 * Set by a host that gives the explorer a bar of its own (a research hub panel): the explorer's
 * actions go into `toolbarSlot` and its view switch shares one row with the query, instead of two
 * header rows above the tree.
 */
export type FileExplorerChrome = { toolbarSlot: HTMLElement | null }

export const FileExplorerChromeContext = createContext<FileExplorerChrome | null>(null)

export function useFileExplorerChrome(): FileExplorerChrome | null {
  return useContext(FileExplorerChromeContext)
}
