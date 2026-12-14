import { useId, useMemo, useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { SecuritySurface } from '@/components/ui/security-surface'
import { translate } from '@/i18n/i18n'
import { cn } from '@/lib/utils'
import { useAppStore } from '@/store'
import { parseExecutionHostId } from '../../../../../shared/execution-host'
import type { ResearchProposal } from '../../../../../shared/research/research-proposals'
import type { ResearchMirrorRequest } from '../../../../../shared/research/research-mirror'
import type { ResearchHostEnv } from '../../../../../shared/research/research-remote-hosts'
import { researchErrorText } from '../research-error-text'
import {
  registerResearchMirror,
  researchMirrorFormProblems,
  researchMirrorTerms,
  resolveResearchMirrorEnds,
  type ResearchMirrorForm,
  type ResearchMirrorFormProblems
} from '../research-mirror-registration'
import { useResearchProposalDecisions } from '../research-proposal-list-state'
import { RAISED_CARD } from '../research-surface-classes'
import { ResearchChatCardFrame } from './research-chat-card-frame'
import type { ResearchChatCardProps } from './research-chat-card-types'

/** "Registered a mirror on Beta for “lora”", from the decision the page's call recorded. */
export function mirrorReceiptText(
  proposal: ResearchProposal,
  request: ResearchMirrorRequest
): string {
  return proposal.state === 'rejected' || proposal.decision?.decision === 'rejected'
    ? translate('research.chatCards.mirror.declined', 'Declined a mirror on {{server}}', {
        server: request.server
      })
    : translate(
        'research.chatCards.mirror.registered',
        'Registered a mirror on {{server}} for “{{project}}”',
        { server: request.server, project: request.project.name }
      )
}

/** `conda lora`, `module cuda/12, gcc/11`: the one environment the Runs start in, if any. */
export function mirrorEnvText(env: ResearchHostEnv): string | null {
  if (env.conda) {
    return `conda ${env.conda}`
  }
  if (env.venv) {
    return `venv ${env.venv}`
  }
  if (env.module) {
    return `module ${[env.module].flat().join(', ')}`
  }
  return null
}

/** The chat's home server by the name the person gave it; null for this computer. */
function useHomeServerName(hostId: string): string | null {
  return useAppStore((state) => {
    const host = parseExecutionHostId(hostId)
    return host?.kind === 'runtime'
      ? (state.runtimeEnvironments.find((environment) => environment.id === host.environmentId)
          ?.name ?? null)
      : null
  })
}

function MirrorFact({
  label,
  children
}: {
  label: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex items-baseline gap-3 text-xs">
      <dt className="w-20 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 flex-1 break-words">{children}</dd>
    </div>
  )
}

function MirrorField({
  label,
  problem,
  controlClassName,
  children
}: {
  label: string
  problem: string | undefined
  /** The control's width and type: a path in mono, a cap in even figures. */
  controlClassName: string
  children: (ids: { input: string; problem: string | undefined }) => React.ReactNode
}): React.JSX.Element {
  const id = useId()
  const problemId = `${id}-problem`
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <div className={controlClassName}>
        {children({ input: id, problem: problem ? problemId : undefined })}
      </div>
      {problem ? (
        <p id={problemId} className="text-2xs text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  )
}

/** Problems shown as the person types; an empty folder only once they tried to register. */
function shownProblems(
  problems: ResearchMirrorFormProblems,
  form: ResearchMirrorForm,
  attempted: boolean
): ResearchMirrorFormProblems {
  return attempted || form.base.trim() ? problems : { ...problems, base: undefined }
}

// Why on the field: the Input primitive owns its type; a path reads in mono, a cap in even figures.
const PATH_FIELD = 'font-mono'
const CAP_FIELD = 'w-24 tabular-nums'

/**
 * A Run an agent sends to a server this project has no mirror on, while the home server's relay
 * is on: register the server once, with its folder and caps, and later Runs go through the
 * person's own relay with this computer off. It is a proposal in the harness's ledger, so the
 * decision goes through the call the Experiment page makes, which also tells the agent.
 */
export function ResearchChatMirrorCard({
  card,
  chat,
  decided
}: ResearchChatCardProps<'mirror'>): React.JSX.Element {
  const { proposal, experiment, request } = card.data
  const decisions = useResearchProposalDecisions(experiment, (next) =>
    decided(mirrorReceiptText(next, request))
  )
  const homeName = useHomeServerName(chat.hostId)
  const [form, setForm] = useState<ResearchMirrorForm>(() => ({
    base: request.base ?? '',
    maxGpus: '',
    maxHours: ''
  }))
  const [attempted, setAttempted] = useState(false)
  const [registering, setRegistering] = useState(false)
  // Why kept: once both servers hold the mirror, a failed decision is retried without a second one.
  const [registered, setRegistered] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const problems = useMemo(() => researchMirrorFormProblems(form), [form])
  const shown = shownProblems(problems, form, attempted)
  const busy = registering || decisions.busyId !== null
  const locked = busy || registered
  const home =
    request.home ?? homeName ?? translate('research.chatCards.mirror.thisServer', 'this server')
  const server = request.server
  const datasets = Object.entries(request.datasets)
  const env = mirrorEnvText(request.env)
  const shownError = error ?? decisions.errors[proposal.id]

  const edit = (field: keyof ResearchMirrorForm) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((current) => ({ ...current, [field]: event.target.value }))

  async function register(): Promise<void> {
    if (busy) {
      return
    }
    if (registered) {
      decisions.decide(proposal, 'approved', '')
      return
    }
    setAttempted(true)
    if (Object.keys(problems).length > 0) {
      return
    }
    const state = useAppStore.getState()
    const ends = resolveResearchMirrorEnds({
      hostId: chat.hostId,
      server,
      environments: state.runtimeEnvironments,
      sshTargetLabels: state.sshTargetLabels
    })
    if ('problem' in ends) {
      setError(ends.problem)
      return
    }
    setRegistering(true)
    setError(null)
    try {
      const homeLabel =
        request.home ??
        ends.homeName ??
        translate('research.chatCards.mirror.thisComputer', 'This computer')
      await registerResearchMirror({
        home: ends.home,
        target: ends.target,
        terms: researchMirrorTerms(request, form, homeLabel),
        server
      })
      setRegistered(true)
      decisions.decide(proposal, 'approved', '')
    } catch (cause) {
      setError(researchErrorText(cause))
    } finally {
      setRegistering(false)
    }
  }

  return (
    <ResearchChatCardFrame
      label={translate('research.chatCards.mirror.label', 'Mirror registration')}
      at={card.at}
    >
      <SecuritySurface>
        <div className={cn(RAISED_CARD, 'space-y-3 px-4 py-3')}>
          <div className="space-y-1">
            <p className="text-[13px] leading-snug">
              {translate(
                'research.chatCards.mirror.question',
                'Let “{{project}}” on {{home}} send Runs to {{server}}?',
                { project: request.project.name, home, server }
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {translate(
                'research.chatCards.mirror.explain',
                "Approve once. {{server}} then accepts only this project's Runs, only inside the folder below, through your own relay, also while this computer is off.",
                { server }
              )}
            </p>
            <p className="text-xs text-muted-foreground" data-mirror-need={request.need}>
              {request.need === 'no-desktop'
                ? translate('research.chatCards.mirror.waits', 'A Run waits for this.')
                : translate(
                    'research.chatCards.mirror.carried',
                    'This time the desktop carried the Run.'
                  )}
            </p>
          </div>
          <div className="space-y-3">
            <MirrorField
              label={translate('research.chatCards.mirror.folder', 'Folder on {{server}}', {
                server
              })}
              problem={shown.base}
              controlClassName={PATH_FIELD}
            >
              {(ids) => (
                <Input
                  id={ids.input}
                  density="compact"
                  value={form.base}
                  placeholder="/data/you/aster"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={locked}
                  aria-invalid={Boolean(shown.base)}
                  aria-describedby={ids.problem}
                  onChange={edit('base')}
                />
              )}
            </MirrorField>
            <div className="flex flex-wrap gap-4">
              <MirrorField
                label={translate('research.chatCards.mirror.maxGpus', 'Max GPUs')}
                problem={shown.maxGpus}
                controlClassName={CAP_FIELD}
              >
                {(ids) => (
                  <Input
                    id={ids.input}
                    density="compact"
                    inputMode="numeric"
                    value={form.maxGpus}
                    placeholder={translate('research.chatCards.mirror.noLimit', 'No limit')}
                    disabled={locked}
                    aria-invalid={Boolean(shown.maxGpus)}
                    aria-describedby={ids.problem}
                    onChange={edit('maxGpus')}
                  />
                )}
              </MirrorField>
              <MirrorField
                label={translate('research.chatCards.mirror.maxHours', 'Max hours')}
                problem={shown.maxHours}
                controlClassName={CAP_FIELD}
              >
                {(ids) => (
                  <Input
                    id={ids.input}
                    density="compact"
                    inputMode="numeric"
                    value={form.maxHours}
                    placeholder={translate('research.chatCards.mirror.noLimit', 'No limit')}
                    disabled={locked}
                    aria-invalid={Boolean(shown.maxHours)}
                    aria-describedby={ids.problem}
                    onChange={edit('maxHours')}
                  />
                )}
              </MirrorField>
            </div>
          </div>
          {datasets.length > 0 || env ? (
            <dl className="space-y-1">
              {datasets.length > 0 ? (
                <MirrorFact label={translate('research.chatCards.mirror.data', 'Data')}>
                  {/* Why a grid: the paths start on one line whatever the ids' lengths. */}
                  <ul className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5">
                    {datasets.map(([id, path]) => (
                      <li key={id} className="col-span-2 grid grid-cols-subgrid items-baseline">
                        <span>{id}</span>
                        <span className="break-all font-mono text-muted-foreground">{path}</span>
                      </li>
                    ))}
                  </ul>
                </MirrorFact>
              ) : null}
              {env ? (
                <MirrorFact label={translate('research.chatCards.mirror.env', 'Environment')}>
                  <span className="font-mono">{env}</span>
                </MirrorFact>
              ) : null}
            </dl>
          ) : null}
          {shownError ? (
            <p role="alert" className="text-xs text-destructive">
              {shownError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-end gap-1" aria-busy={busy}>
            <Button
              size="xs"
              variant="ghost"
              disabled={locked}
              onClick={() => decisions.decide(proposal, 'rejected', '')}
            >
              {translate('research.chatCards.mirror.decline', 'Decline')}
            </Button>
            <Button size="xs" disabled={busy} onClick={() => void register()}>
              {registering ? (
                <Loader2 className="animate-spin" aria-hidden />
              ) : (
                <Check aria-hidden />
              )}
              {translate('research.chatCards.mirror.register', 'Register')}
            </Button>
          </div>
        </div>
      </SecuritySurface>
    </ResearchChatCardFrame>
  )
}
