import { ipcRenderer } from 'electron'
import type {
  ArxivPaperMetadata,
  LibraryPdfImportResult,
  ResearchLibraryDocument
} from '../../shared/research/research-library'
import type { DoiPaperMetadata } from '../../shared/research/research-library-doi'
import type { TitleQuery } from '../../shared/research/research-library-paper-match'

export type LibraryTitleSearchResult =
  | { source: 'arxiv'; paper: ArxivPaperMetadata }
  | { source: 'crossref'; paper: DoiPaperMetadata }

export type ResearchLibraryApi = {
  read: () => Promise<ResearchLibraryDocument>
  save: (document: ResearchLibraryDocument) => Promise<ResearchLibraryDocument>
  /** Another window saved; added with research page windows, so renderers feature-detect it. */
  onChanged?: (callback: (document: ResearchLibraryDocument) => void) => () => void
  lookupArxiv: (params: { reference: string }) => Promise<ArxivPaperMetadata>
  /** Crossref details for a DOI; added after lookupArxiv, so renderers feature-detect it. */
  lookupDoi?: (params: { reference: string }) => Promise<DoiPaperMetadata>
  /** The paper a citation names, when arXiv or Crossref finds a confident match; feature-detect. */
  searchTitle?: (params: TitleQuery) => Promise<LibraryTitleSearchResult | null>
  downloadArxivPdf: (params: {
    workspacePath: string
    reference: string
  }) => Promise<{ relativePath: string }>
  importPdf: (params: { workspacePath: string }) => Promise<LibraryPdfImportResult>
  /** A PDF the person dropped or pasted, copied into the papers folder; feature-detect it. */
  importPdfBytes?: (params: {
    workspacePath: string
    fileName: string
    bytes: Uint8Array
  }) => Promise<LibraryPdfImportResult>
}

export const researchLibraryApi: ResearchLibraryApi = {
  read: () => ipcRenderer.invoke('researchLibrary:read'),
  save: (document) => ipcRenderer.invoke('researchLibrary:save', document),
  onChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, document: ResearchLibraryDocument): void =>
      callback(document)
    ipcRenderer.on('researchLibrary:changed', listener)
    return () => ipcRenderer.removeListener('researchLibrary:changed', listener)
  },
  lookupArxiv: (params) => ipcRenderer.invoke('researchLibrary:lookupArxiv', params),
  lookupDoi: (params) => ipcRenderer.invoke('researchLibrary:lookupDoi', params),
  searchTitle: (params) => ipcRenderer.invoke('researchLibrary:searchTitle', params),
  downloadArxivPdf: (params) => ipcRenderer.invoke('researchLibrary:downloadArxivPdf', params),
  importPdf: (params) => ipcRenderer.invoke('researchLibrary:importPdf', params),
  importPdfBytes: (params) => ipcRenderer.invoke('researchLibrary:importPdfBytes', params)
}
