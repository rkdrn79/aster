// What a researcher does with one Run besides reading it: copy its id, command, config or folder,
// save its whole log to this Mac, reveal or open it where it lives. One list, shown in the Run's
// ⋯ menu and in the right-click menu of every row that names a Run.
import { useState, type ComponentType, type ReactNode } from 'react'
import { Copy, Download, FolderOpen, FileText, SquareTerminal, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { translate } from '@/i18n/i18n'
import { getRevealInFileManagerLabel, revealInFileManager } from '@/lib/reveal-in-file-manager'
import { isWebClientLocation } from '@/lib/web-client-location'
import { relativePathInsideRoot } from '../../../../shared/cross-platform-path'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host'
import type { ResearchRunRecord } from '../../../../shared/research/research-records'
import { downloadProjectFile, runDownloadWithToast } from './research-figure-download'
import { researchErrorText } from './research-error-text'
import { useRemoteHostLabel } from './research-host-label'
import { openResearchView } from './research-navigation'
import { openResearchPanel } from './research-panel-dock-store'
import { useResearchPanelHost } from './research-panel-host'
import { copyTextWithToast, safeDownloadName } from './research-save-to-computer'
import { readResearchRunManifest, readResearchTextFile } from './research-source-reader'
import { useResearchRunHostStore } from './research-run-hosts'
import { createResearchShellTerminal } from './research-terminal-launch'
import { catalogRunReference } from './use-research-harness-experiment'

/** The id a person or an agent types for this Run: `<experiment>/<run>`, else its record id. */
export function researchRunId(run: Pick<ResearchRunRecord, 'id' | 'manifestPath'>): string {
  return catalogRunReference(run) ?? run.id
}

/** The folder that holds the Run's files (run.json, metrics, log), as its host names it. */
export function researchRunFolder(
  run: Pick<ResearchRunRecord, 'manifestPath' | 'sourcePath'>
): string {
  const file = run.manifestPath ?? run.sourcePath
  return file.replace(/[\\/][^\\/]*$/, '')
}

/** The file name a saved log gets: the Run's id, with the log's own extension when it has one. */
export function researchRunLogFileName(
  run: Pick<ResearchRunRecord, 'id' | 'manifestPath' | 'logPath'>
): string {
  const extension = /\.(log|txt|out|err)$/i.exec(run.logPath ?? '')?.[0].toLowerCase() ?? '.log'
  return `${safeDownloadName(researchRunId(run), 'run')}${extension}`
}

/** `ssh -t host 'cd <cwd> && exec $SHELL -l'`: a way into the folder on the machine that ran it. */
export function sshCommandFor(host: string, cwd: string | null | undefined): string {
  const quoted = cwd ? ` 'cd ${cwd.replaceAll("'", `'\\''`)} && exec $SHELL -l'` : ''
  return cwd ? `ssh -t ${host}${quoted}` : `ssh ${host}`
}

function ownerOf(run: ResearchRunRecord) {
  return { hostId: run.hostId, workspaceId: run.workspaceId, workspacePath: run.workspacePath }
}

async function copyCommand(run: ResearchRunRecord): Promise<void> {
  try {
    const manifest = await readResearchRunManifest(run)
    const command = manifest?.command ?? manifest?.launch?.argv?.join(' ') ?? null
    if (!command) {
      toast.info(translate('research.runActions.noCommand', 'This Run recorded no command.'))
      return
    }
    await copyTextWithToast(command, translate('research.runActions.whatCommand', 'command'))
  } catch (cause) {
    toast.error(translate('research.runActions.copyFailed', "Couldn't read the Run"), {
      description: researchErrorText(cause)
    })
  }
}

async function copyConfig(run: ResearchRunRecord): Promise<void> {
  if (!run.configPath) {
    return
  }
  try {
    const config = await readResearchTextFile(run, run.configPath)
    await copyTextWithToast(config, translate('research.runActions.whatConfig', 'config'))
  } catch (cause) {
    toast.error(translate('research.runActions.configFailed', "Couldn't read the config"), {
      description: researchErrorText(cause)
    })
  }
}

/** Saves the whole log file, not the tail the panel loaded; a server's file goes through main. */
export function saveRunLog(run: ResearchRunRecord): void {
  if (!run.logPath) {
    return
  }
  const relative = relativePathInsideRoot(run.workspacePath, run.logPath) || run.logPath
  void runDownloadWithToast(() =>
    downloadProjectFile(ownerOf(run), relative, researchRunLogFileName(run))
  )
}

/** A shell in the Run's folder, as a Terminal panel; on a server project that shell is there. */
function openRunTerminal(run: ResearchRunRecord, inPanel: boolean): void {
  const tabId = createResearchShellTerminal(run.workspaceId, researchRunFolder(run))
  openResearchPanel({ kind: 'terminal', target: tabId }, { placement: 'side' })
  if (!inPanel) {
    // Why: from a full page the new panel lives in the hub, so show the hub.
    openResearchView('research-hub')
  }
}

async function copySshCommand(run: ResearchRunRecord, host: string): Promise<void> {
  const manifest = await readResearchRunManifest(run).catch(() => null)
  await copyTextWithToast(
    sshCommandFor(host, manifest?.launch?.cwd),
    translate('research.runActions.whatSsh', 'ssh command')
  )
}

type MenuItemProps = {
  onSelect?: (event: Event) => void
  disabled?: boolean
  className?: string
  children: ReactNode
}

/**
 * The Run's actions as menu rows. `Item` and `Separator` are the dropdown's or the context menu's,
 * so both menus list the same things in the same order.
 */
export function ResearchRunActionItems({
  run,
  Item,
  Separator,
  lead,
  onOpenLog,
  onDetach
}: {
  run: ResearchRunRecord
  Item: ComponentType<MenuItemProps>
  Separator: ComponentType
  /** Rows this surface adds first (Open, Compare), already built with `Item`. */
  lead?: ReactNode
  onOpenLog?: (() => void) | null
  onDetach?: (() => void) | null
}): React.JSX.Element {
  const server = useRemoteHostLabel(run.hostId)
  const inPanel = useResearchPanelHost() !== null
  const hostFacts = useResearchRunHostStore((state) =>
    run.manifestPath ? state.byManifest[run.manifestPath] : undefined
  )
  const recordedOn = hostFacts?.recordedOn ?? null
  const logHere = Boolean(run.logPath) && hostFacts?.log.state !== 'missing'
  const local = run.hostId === LOCAL_EXECUTION_HOST_ID
  const canSave = !isWebClientLocation()
  return (
    <>
      {lead}
      {lead ? <Separator /> : null}
      <Item
        onSelect={() =>
          void copyTextWithToast(
            researchRunId(run),
            translate('research.runActions.whatId', 'Run id')
          )
        }
      >
        <Copy aria-hidden />
        {translate('research.runActions.copyId', 'Copy Run id')}
      </Item>
      <Item onSelect={() => void copyCommand(run)}>
        <Copy aria-hidden />
        {translate('research.runActions.copyCommand', 'Copy command')}
      </Item>
      {run.configPath ? (
        <Item onSelect={() => void copyConfig(run)}>
          <Copy aria-hidden />
          {translate('research.runActions.copyConfig', 'Copy config')}
        </Item>
      ) : null}
      <Item
        onSelect={() =>
          void copyTextWithToast(
            researchRunFolder(run),
            translate('research.runActions.whatFolder', 'folder path')
          )
        }
      >
        <Copy aria-hidden />
        {translate('research.runActions.copyFolder', 'Copy folder path')}
      </Item>
      <Separator />
      {run.logPath ? (
        <>
          {canSave ? (
            <Item disabled={!logHere} onSelect={() => saveRunLog(run)}>
              <Download aria-hidden />
              {translate('research.runActions.saveLog', 'Save log…')}
            </Item>
          ) : null}
          {onOpenLog ? (
            <Item disabled={!logHere} onSelect={onOpenLog}>
              <FileText aria-hidden />
              {translate('research.runActions.openLog', 'Open full log')}
            </Item>
          ) : null}
        </>
      ) : null}
      {local && canSave ? (
        <Item
          onSelect={() => void revealInFileManager(researchRunFolder(run), LOCAL_EXECUTION_HOST_ID)}
        >
          <FolderOpen aria-hidden />
          {getRevealInFileManagerLabel()}
        </Item>
      ) : null}
      {canSave ? (
        <Item onSelect={() => openRunTerminal(run, inPanel)}>
          <SquareTerminal aria-hidden />
          {server
            ? translate('research.runActions.openOnServer', 'Open on {{server}}', { server })
            : translate('research.runActions.openTerminal', 'Open terminal in the Run folder')}
        </Item>
      ) : null}
      {recordedOn ? (
        <Item onSelect={() => void copySshCommand(run, recordedOn)}>
          <Copy aria-hidden />
          {translate('research.runActions.copySsh', 'Copy ssh command for {{host}}', {
            host: recordedOn
          })}
        </Item>
      ) : null}
      {onDetach ? (
        <>
          <Separator />
          <Item onSelect={onDetach}>
            <Trash2 aria-hidden />
            {translate('research.runInspector.actions.detach', 'Detach from experiment')}
          </Item>
        </>
      ) : null}
    </>
  )
}

/** Right-click on a row that stands for a Run: the same actions as the Run's ⋯ menu. */
export function ResearchRunContextMenu({
  run,
  lead,
  onOpenLog,
  onDetach,
  children
}: {
  run: ResearchRunRecord
  lead?: ReactNode
  onOpenLog?: (() => void) | null
  onDetach?: (() => void) | null
  children: React.ReactElement
}): React.JSX.Element {
  // Why mount on open: a list of hundreds of rows must not each read host facts and labels.
  const [open, setOpen] = useState(false)
  return (
    <ContextMenu onOpenChange={setOpen}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="min-w-56">
        {open ? (
          <ResearchRunActionItems
            run={run}
            Item={ContextMenuItem}
            Separator={ContextMenuSeparator}
            lead={lead}
            onOpenLog={onOpenLog}
            onDetach={onDetach}
          />
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  )
}
