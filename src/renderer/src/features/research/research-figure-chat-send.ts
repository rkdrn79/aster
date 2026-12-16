import { translate } from '@/i18n/i18n'
import { withAsterContext } from '../../../../shared/aster-context-block'
import {
  figureFilePaths,
  figurePage,
  newFigureScene,
  type FigureSize
} from '../../../../research-harness/research-figures-model.mjs'
import {
  buildFigureMessageContext,
  buildFigureQuickPrompt,
  figureContextKey,
  type FigurePromptContext
} from './research-figures-agent-prompts'
import {
  openFigureChatSession,
  sendFigurePrompt,
  withFigureMessageContext,
  type FiguresAgentScope
} from './research-figures-agent-session'
import { attachFigureTurnSession, beginFigureTurn, failFigureTurn } from './research-figure-turn'
import { warmFigureCritic } from './research-figure-critic'
import type { FigureTarget } from './research-figures-export'
import { openFigureSlug } from './research-figures-store'
import { projectAbsolutePath, type ProjectFileOwner } from './research-project-files'
import { currentFigurePromptModes } from './research-figure-reference-library'
import { RESEARCH_SKILLS, type ResearchSkill } from './research-skill-pointers'

/** How a new figure starts; everything but Blank asks the Figure agent right after creating it. */
export type FigureStart = 'blank' | 'describe' | 'method' | 'template' | 'image' | 'plot'

/** Kit templates people start from most; `figures kit templates` lists them all for the agent. */
// Why getters: the detail follows the language when it is read, not when the module loads.
export const FIGURE_TEMPLATES: readonly { id: string; label: string; readonly detail: string }[] = [
  {
    id: 'transformer',
    label: 'Transformer block',
    get detail() {
      return translate('research.figures.templates.transformer', 'pre-norm block ×N in a panel')
    }
  },
  {
    id: 'clip',
    label: 'CLIP',
    get detail() {
      return translate(
        'research.figures.templates.clip',
        'image and text encoders, similarity matrix'
      )
    }
  },
  {
    id: 'diffusion',
    label: 'Diffusion',
    get detail() {
      return translate('research.figures.templates.diffusion', 'x_T → … → x_0 on noisy thumbnails')
    }
  },
  {
    id: 'unet',
    label: 'U-Net',
    get detail() {
      return translate('research.figures.templates.unet', 'down, bottleneck, up, skip links')
    }
  },
  {
    id: 'vq',
    label: 'VQ codebook',
    get detail() {
      return translate('research.figures.templates.vq', 'nearest code lookup, z_e → z_q')
    }
  },
  {
    id: 'moe',
    label: 'Mixture of experts',
    get detail() {
      return translate('research.figures.templates.moe', 'router and experts, top-k')
    }
  },
  {
    id: 'lora',
    label: 'LoRA',
    get detail() {
      return translate('research.figures.templates.lora', 'frozen W beside trained A·B')
    }
  },
  {
    id: 'qformer',
    label: 'Q-Former',
    get detail() {
      return translate(
        'research.figures.templates.qformer',
        'learned queries over a frozen encoder'
      )
    }
  },
  {
    id: 'kvcache',
    label: 'KV cache',
    get detail() {
      return translate('research.figures.templates.kvcache', 'cached keys and values, the new step')
    }
  }
]

/** The prompt context of a figure that was just created and is not on the canvas yet. */
export function newFigurePromptContext(input: {
  owner: ProjectFileOwner
  folder: string
  manuscript: string | null
  slug: string
  size: FigureSize
}): FigurePromptContext {
  const { owner, folder, slug } = input
  return {
    folderPath: projectAbsolutePath(owner, folder),
    workFolderPath: projectAbsolutePath(owner, folder),
    manuscriptPath: input.manuscript ? projectAbsolutePath(owner, input.manuscript) : null,
    figure: {
      slug,
      scenePath: projectAbsolutePath(owner, figureFilePaths(folder, slug).scene),
      page: figurePage(newFigureScene(input.size).elements)
    },
    modes: currentFigurePromptModes(owner)
  }
}

/**
 * The figure a request is about, as it was just before the send ("before send"); for a plot, its
 * files are read from disk instead.
 */
export type FigureSendTrack = { target: FigureTarget; beforeText: string | null; plot?: boolean }

/**
 * Sends a request as one tracked turn to its figure's own chat, like the quick actions: "before
 * send" goes to that figure's History and its list entry follows the agent until the turn ends.
 */
async function sendTracked(
  scope: FiguresAgentScope,
  input: { request: string; prompt: string; key?: string; skill?: ResearchSkill },
  track: FigureSendTrack | null,
  slug: string | null
): Promise<string | null> {
  const id = beginFigureTurn({
    target: track?.target ?? null,
    plot: track?.plot ?? false,
    request: input.request,
    prompt: input.prompt,
    scope,
    beforeText: track?.beforeText ?? null
  })
  const failure = await sendFigurePrompt(scope, slug, input.prompt, {
    contextKey: input.key,
    onSession: (sessionId) => attachFigureTurnSession(id, sessionId),
    ...(input.skill ? { skill: input.skill } : {})
  })
  if (failure) {
    failFigureTurn(id, failure)
  }
  return failure
}

/** Sends what the person typed to its figure's chat, with context when that chat has not seen it. */
export async function sendFigureChatText(
  scope: FiguresAgentScope,
  context: FigurePromptContext,
  text: string,
  track: FigureSendTrack | null = null
): Promise<string | null> {
  const message = buildFigureMessageContext(context)
  // Why the open figure last: its canvas may not be ready yet, and the chat is still its own.
  const slug =
    track?.target.slug ?? context.figure?.slug ?? context.plot?.slug ?? openFigureSlug(scope)
  const sessionId = await openFigureChatSession(scope, slug)
  const prompt = sessionId
    ? withFigureMessageContext(sessionId, text, message)
    : withAsterContext(text, { label: message.label, body: message.body })
  return sendTracked(scope, { request: text, prompt, key: message.key }, track, slug)
}

function templatePrompt(context: FigurePromptContext, template: string): string {
  const message = buildFigureMessageContext(context)
  return withAsterContext(`Start this figure from the ${template} template.`, {
    label: message.label,
    body: [
      message.body,
      `Draw \`fig.template('${template}', { id: '${template}', x, y })\` inside the page (\`node H/cli.mjs figures kit ${template}\` prints its options), then rename its labels to the manuscript's terms and notation. Check and preview as above, then tell me in one sentence what to change next.`
    ].join('\n')
  })
}

/**
 * The New figure dialog's plot start: the person's words (or Plot from Runs without them), and
 * the slug and size they chose, so the agent makes exactly that plot.
 */
export function plotStartPrompt(
  prompt: string,
  plot: { slug: string | null; words: string; size: string | null }
): string {
  const visible = plot.words ? 'Plot a distribution or trajectory.' : 'Plot results from the Runs.'
  const make = plot.slug
    ? ` Make it as the plot ${plot.slug}: \`node H/cli.mjs figures plot new --name "${plot.slug}" --slug ${plot.slug} --kind <kind>${plot.size ? ` --size ${plot.size}` : ''}\`.`
    : ''
  return prompt.replace(visible, `${plot.words ? `Plot: ${plot.words}` : visible}${make}`)
}

/** Asks the agent for the start the person picked; null once sent, else what went wrong. */
export async function sendFigureStart(
  scope: FiguresAgentScope,
  context: FigurePromptContext,
  start: { kind: FigureStart; description: string; template: string },
  /** The new figure, or the new plot (whose chat and History its slug keys). */
  track: FigureSendTrack | null = null
): Promise<string | null> {
  const failure = await sendStart(scope, context, start, track)
  if (
    !failure &&
    (start.kind === 'method' || start.kind === 'describe' || start.kind === 'template')
  ) {
    warmFigureCritic(scope, track?.plot ? null : (track?.target ?? null))
  }
  return failure
}

function sendStart(
  scope: FiguresAgentScope,
  context: FigurePromptContext,
  start: { kind: FigureStart; description: string; template: string },
  /** The new figure, or the new plot (whose chat and History its slug keys). */
  track: FigureSendTrack | null = null
): Promise<string | null> {
  const key = figureContextKey(context)
  switch (start.kind) {
    case 'blank':
    case 'image':
      return Promise.resolve(null)
    case 'describe':
      return sendFigureChatText(scope, context, start.description.trim(), track)
    case 'method':
      return sendTracked(
        scope,
        {
          request: translate('research.figures.quick.drawMethod', 'Draw from the method section'),
          prompt: buildFigureQuickPrompt(context, 'draw-method'),
          key,
          skill: RESEARCH_SKILLS.figures
        },
        track,
        context.figure?.slug ?? null
      )
    case 'template':
      return sendTracked(
        scope,
        {
          request: translate(
            'research.figures.requests.template',
            'Start from the {{name}} template',
            {
              name: start.template
            }
          ),
          prompt: templatePrompt(context, start.template),
          key,
          skill: RESEARCH_SKILLS.figures
        },
        track,
        context.figure?.slug ?? null
      )
    case 'plot': {
      const slug = track?.target.slug ?? context.figure?.slug ?? null
      const page = context.figure?.page ?? null
      const words = start.description.trim()
      return sendTracked(
        scope,
        {
          request: words
            ? translate('research.figures.requests.plot', 'Plot: {{words}}', { words })
            : translate('research.figures.quick.plot', 'Plot from Runs'),
          prompt: plotStartPrompt(
            buildFigureQuickPrompt({ ...context, figure: null }, words ? 'plot-dist' : 'plot'),
            { slug, words, size: page ? `${page.widthIn}x${page.heightIn}` : null }
          ),
          skill: RESEARCH_SKILLS.figures
        },
        track,
        slug
      )
    }
  }
}
