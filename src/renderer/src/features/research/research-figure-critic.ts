import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { withAsterContext } from '../../../../shared/aster-context-block'
import { isTuiAgent } from '../../../../shared/tui-agent-config'
import type { TuiAgent } from '../../../../shared/tui-agent'
import { FIGURE_ART_DIRECTOR_RULE } from '../../../../research-harness/research-figures-style-rules.mjs'
import { researchChatTitle } from './research-chat-label'
import { writingAgentScopeKey } from './research-conversation-home'
import { figureAgentSessionId, type FiguresAgentScope } from './research-figure-chat-slots'
import {
  criticAnswersWant,
  readCarefulCritic,
  readCarefulRecord,
  writeCarefulCritic,
  writeCarefulCriticFailure
} from './research-figure-careful'
import { currentFigurePromptModes } from './research-figure-reference-library'
import type { FigureTarget } from './research-figures-export'
import { useResearchRecords } from './research-records-store'
import { RESEARCH_SKILLS } from './research-skill-pointers'

// Careful drawing's art director: a separate chat Aster starts for one figure, with the same agent
// (and so the same model settings) as the figure's own chat. The Figure agent reaches it through
// Aster's orchestration mail (send a question, wait, read the reply); `figures careful --review`
// reads the address written here. The background watch (ResearchFigureBackgroundRenderer) starts
// the chat an agent asks for, whatever page or project window the person is on.

/** The art director's standing brief: who it is, how requests arrive, what it answers. */
export function buildFigureCriticPrompt(input: { slug: string; title: string | null }): string {
  const name = input.title ? `"${input.title}" (${input.slug})` : input.slug
  return withAsterContext(`Be the art director for the figure ${name}.`, {
    label: `Art director ${input.slug}`,
    body: [
      `You are the art director for the figure ${name} in this research project: a separate reviewer, not the Figure agent that draws it. Never edit files, run its drawing script or redraw anything; look, measure and answer.`,
      'The Figure agent sends one request per round with `aster orchestration send`; it arrives in this chat as Aster mail. Read it with `aster orchestration check --json` (its id is the message id), open every image it names (the print-size render, the reference it follows) and look closely, then answer with `aster orchestration reply --id <message_id> --body "<your answer>"`.',
      FIGURE_ART_DIRECTOR_RULE,
      `Measure before you write a number: \`node H/cli.mjs figures critique --figure ${input.slug}\` and \`node H/cli.mjs figures check --figure ${input.slug}\` print sizes, gaps, colours and text sizes, and only read (\`aster research harness-path\` gives H).`,
      'Reply now with one word, "Ready", and wait for the first request.'
    ].join('\n')
  })
}

/** The agent of the figure's own chat; the research default (or Claude) when it has none. */
export function criticAgent(scope: FiguresAgentScope, slug: string): TuiAgent {
  const state = useAppStore.getState()
  const sessionId = figureAgentSessionId(useResearchRecords.getState().document, scope, slug)
  const tab = sessionId
    ? (state.unifiedTabsByWorktree[scope.workspaceId] ?? []).find(
        (entry) => entry.entityId === sessionId
      )
    : undefined
  if (isTuiAgent(tab?.agentSessionAgent)) {
    return tab.agentSessionAgent
  }
  const preferred = state.settings?.defaultTuiAgent
  return preferred === 'claude' || preferred === 'codex' ? preferred : 'claude'
}

async function chatOpen(scope: FiguresAgentScope, sessionId: string): Promise<boolean> {
  const { researchChatSessionTabs } = await import('./ResearchAgentChatPane')
  const state = useAppStore.getState()
  return researchChatSessionTabs(
    state,
    state.unifiedTabsByWorktree[scope.workspaceId] ?? [],
    scope.hostId
  ).some((tab) => tab.entityId === sessionId)
}

const starting = new Map<string, Promise<string | null>>()

async function startCritic(
  scope: FiguresAgentScope,
  target: FigureTarget,
  title: string | null,
  replace: boolean,
  serves: string | null
): Promise<string | null> {
  const current = await readCarefulCritic(target.owner, target)
  const sessionId = current?.address.slice('orca_session_id:'.length)
  if (current && sessionId && !replace && (await chatOpen(scope, sessionId))) {
    return null
  }
  const author = criticAgent(scope, target.slug)
  // A worker on the Figures chain, from another provider than the Figure agent when one is set up.
  const { launchRoutedResearchChat } = await import('./research-worker-launch')
  const launched = await launchRoutedResearchChat({
    category: 'figures',
    reviewOf: author,
    hostId: scope.hostId,
    workspaceId: scope.workspaceId,
    agent: author,
    prompt: buildFigureCriticPrompt({ slug: target.slug, title }),
    label: researchChatTitle('Art director', title ?? target.slug),
    activate: false,
    skill: RESEARCH_SKILLS.figures,
    // Why: the window that renders figures starts it, and with the main window closed that is a
    // project window, which has no main window to route the start through.
    startHereIfNoMainWindow: true
  })
  if ('error' in launched) {
    return `The art director could not start: ${launched.error}`
  }
  await writeCarefulCritic(target.owner, target, {
    address: `orca_session_id:${launched.sessionId}`,
    agent: launched.agent,
    startedAt: new Date().toISOString(),
    ...(serves ? { served: serves } : {})
  })
  return null
}

/**
 * Starts the figure's art director unless a live one is already there (`replace`: the Figure agent
 * asked for a new one). One start at a time per figure; resolves to an error to show, or null.
 */
export function ensureFigureCritic(
  scope: FiguresAgentScope,
  target: FigureTarget,
  options: { title?: string | null; replace?: boolean; serves?: string | null } = {}
): Promise<string | null> {
  const key = `${writingAgentScopeKey(scope)}|${target.folder}|${target.slug}`
  const running = starting.get(key)
  if (running) {
    return running
  }
  const run = startCritic(
    scope,
    target,
    options.title ?? null,
    options.replace ?? false,
    options.serves ?? null
  ).catch(
    (cause: unknown) =>
      `The art director could not start: ${cause instanceof Error ? cause.message : String(cause)}`
  )
  starting.set(key, run)
  void run.finally(() => starting.delete(key))
  return run
}

/**
 * A whole-figure request just went out with careful drawing on: start its art director now, so
 * it is ready by the first review (the Figure agent can still ask for one later).
 */
export function warmFigureCritic(scope: FiguresAgentScope, target: FigureTarget | null): void {
  if (!target || !currentFigurePromptModes(scope).careful) {
    return
  }
  void ensureFigureCritic(scope, target).then((failure) => {
    if (failure) {
      toast.error(failure)
    }
  })
}

/**
 * An agent ran `figures careful --review` with no art director (or asked for a new one): starts
 * the chat for the ask the record holds, or says in the project why it could not, so the agent is
 * told instead of waiting. Safe to call for a figure that needs nothing.
 */
export async function startWantedFigureCritic(target: FigureTarget): Promise<void> {
  const record = await readCarefulRecord(target.owner, target).catch(() => null)
  if (!record?.wantCritic) {
    return
  }
  const critic = await readCarefulCritic(target.owner, target).catch(() => null)
  if (criticAnswersWant(critic, record.wantCritic)) {
    return
  }
  const scope = { hostId: target.owner.hostId, workspaceId: target.owner.workspaceId }
  const failure = await ensureFigureCritic(scope, target, {
    replace: true,
    serves: record.wantCritic
  })
  if (failure) {
    // Why a toast too: the person may be anywhere in Aster, and the agent is waiting on it.
    toast.error(failure)
  }
  await writeCarefulCriticFailure(
    target.owner,
    target,
    failure
      ? { wantCritic: record.wantCritic, message: failure, at: new Date().toISOString() }
      : null
  ).catch(() => undefined)
}
