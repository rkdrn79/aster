import { useCallback } from 'react'
import { useFigureEditorHandle } from './research-figure-editor-handle'
import { newFigurePromptContext, sendFigureStart } from './research-figure-chat-send'
import { figurePromptContext, type FigureRequestHost } from './research-figure-prompt-context'
import type { FigureReference } from './research-figure-recreate'
import { AGENT_TAB_ID, openFigureSidePanelTab } from './research-figure-side-panel'
import {
  buildFigureMessageContext,
  type FigureQuickRequest
} from './research-figures-agent-prompts'
import type { FigureMessageContext, FiguresAgentScope } from './research-figures-agent-session'
import { openFiguresSidePanel } from './research-figures-layout-mode'
import { newFigureSendTrack, newPlotSendTrack } from './research-figures-page-helpers'
import { createFigure, expectFigureSelection } from './research-figures-store'
import type { ProjectFileOwner } from './research-project-files'
import type { NewFigureRequest } from './ResearchFigureNewDialog'
import { figuresFolderUnknownText } from './research-figure-texts'

function errorText(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** What the Figures page sends and creates: the agent requests and the New figure dialog. */
export function useFiguresPageRequests(input: {
  owner: ProjectFileOwner
  folder: string | null
  manuscript: string | null
  agentScope: FiguresAgentScope
  openSlug: string | null
  /** The open plot's slug; null when a diagram, a file or nothing is open. */
  openPlot: string | null
  onRecreate: () => void
}) {
  const { owner, folder, manuscript, agentScope, openSlug, openPlot, onRecreate } = input

  function requestHost(): FigureRequestHost {
    const handle = useFigureEditorHandle.getState().handle
    const open = handle && openSlug !== null && handle.target.slug === openSlug
    return {
      api: open ? handle.api : null,
      target: open ? handle.target : null,
      folder: folder ?? '',
      owner,
      manuscript,
      scope: agentScope,
      save: open ? handle.save : async () => true,
      plot: open ? null : openPlot
    }
  }

  const messageContext = useCallback((): FigureMessageContext | null => {
    if (!folder) {
      return null
    }
    const handle = useFigureEditorHandle.getState().handle
    const open = handle && openSlug !== null && handle.target.slug === openSlug
    return buildFigureMessageContext(
      figurePromptContext({
        api: open ? handle.api : null,
        target: open ? handle.target : null,
        folder,
        owner,
        manuscript,
        plot: open ? null : openPlot
      })
    )
  }, [folder, owner, manuscript, openSlug, openPlot])

  async function quickRequest(request: FigureQuickRequest): Promise<string | null> {
    if (!folder) {
      return figuresFolderUnknownText()
    }
    const { sendFigureQuickRequest } = await import('./research-figure-requests')
    return sendFigureQuickRequest(requestHost(), request)
  }

  async function sendRecreate(
    reference: FigureReference,
    matchPage: boolean,
    maxHeightIn: number | null
  ) {
    const { sendFigureRecreateRequest } = await import('./research-figure-recreate')
    const failure = await sendFigureRecreateRequest(
      requestHost(),
      reference,
      matchPage,
      maxHeightIn
    )
    if (!failure) {
      openFiguresSidePanel()
    }
    return failure
  }

  async function createFromDialog(request: NewFigureRequest): Promise<string | null> {
    if (!folder) {
      return figuresFolderUnknownText()
    }
    try {
      if (request.start !== 'plot') {
        await createFigure(owner, request.slug, request.size, request.name)
      }
    } catch (cause) {
      return errorText(cause)
    }
    if (request.start === 'image') {
      onRecreate()
      return null
    }
    const context = newFigurePromptContext({
      owner,
      folder,
      manuscript,
      slug: request.slug,
      size: request.size
    })
    const failure = await sendFigureStart(
      agentScope,
      context,
      { kind: request.start, description: request.description, template: request.template },
      request.start === 'plot'
        ? newPlotSendTrack(owner, folder, request.slug)
        : request.start === 'blank'
          ? null
          : await newFigureSendTrack(owner, folder, request.slug)
    )
    if (request.start === 'plot' && !failure) {
      // Why: the plot is listed once the agent writes its script; the page then opens it.
      expectFigureSelection(owner, { kind: 'plot', slug: request.slug })
    }
    if (request.start !== 'blank') {
      openFigureSidePanelTab(AGENT_TAB_ID)
      openFiguresSidePanel()
    }
    return failure
  }

  return { requestHost, messageContext, quickRequest, sendRecreate, createFromDialog }
}
