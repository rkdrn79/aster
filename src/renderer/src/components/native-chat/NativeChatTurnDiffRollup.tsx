import { ChevronRight } from 'lucide-react'
import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import type { RuntimeFileOperationArgs } from '@/runtime/runtime-file-client-types'
import { translate } from '@/i18n/i18n'
import { DiffLineCounts } from '../right-sidebar/source-control/listing/diff-line-counts'
import { NativeChatDiffCard } from './NativeChatDiffCard'
import { NativeChatExpandable } from './NativeChatExpandable'
import {
  useNativeChatHubChangedFiles,
  type NativeChatHubChangedFiles
} from './native-chat-hub-changed-files'
import { useNativeChatDisclosure } from './native-chat-disclosure-store'
import {
  nativeChatTurnDiffEditFile,
  type NativeChatDiffTarget,
  type NativeChatTurnDiff,
  type NativeChatTurnDiffFile
} from './native-chat-turn-diffs'

function TurnDiffFilePatches({ file }: { file: NativeChatTurnDiffFile }): React.JSX.Element {
  return (
    <div className="pl-2">
      {file.edits.map((edit) => {
        const patch = nativeChatTurnDiffEditFile(edit)
        return patch ? (
          <NativeChatDiffCard
            key={`${edit.target.messageId}:${edit.target.editKey}:${edit.fileIndex}`}
            file={patch}
            initialOpen
            disclosureKey={`turn-diff-card:${edit.target.messageId}:${edit.target.editKey}:${edit.fileIndex}`}
          />
        ) : null
      })}
    </div>
  )
}

function TurnDiffFileRow({
  file,
  onReveal,
  hub
}: {
  file: NativeChatTurnDiffFile
  onReveal: (target: NativeChatDiffTarget) => void
  /** In the Research hub a file's name opens its diff in the Editor panel, not inline. */
  hub: NativeChatHubChangedFiles | null
}): React.JSX.Element {
  const pathId = useId()
  const disclosureKey = `turn-diff:${file.edits[0]?.target.messageId}:${file.path}`
  const { open, setOpen } = useNativeChatDisclosure(disclosureKey, false)
  return (
    <div>
      <div className="flex min-w-0 items-center">
        <Button
          variant="ghost"
          size="xs"
          className="min-w-0 flex-1 justify-start"
          title={
            hub
              ? translate(
                  'components.native-chat.turnDiff.openInEditor',
                  'Open the diff in the Editor'
                )
              : undefined
          }
          onClick={() => (hub ? hub.openFile(file.path) : onReveal(file.target))}
        >
          <span id={pathId} className="min-w-0 truncate font-mono" title={file.path}>
            {hub ? hub.displayPath(file.path) : file.path}
          </span>
          <DiffLineCounts added={file.added} removed={file.removed} />
        </Button>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={
            open
              ? translate('components.native-chat.turnDiff.hideDiff', 'Hide diff')
              : translate('components.native-chat.turnDiff.showDiff', 'Show diff')
          }
          aria-describedby={pathId}
          title={file.path}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <ChevronRight aria-hidden className={open ? 'size-4 rotate-90' : 'size-4'} />
        </Button>
      </div>
      <NativeChatExpandable open={open}>
        <TurnDiffFilePatches file={file} />
      </NativeChatExpandable>
    </div>
  )
}

export function NativeChatTurnDiffRollup({
  diff,
  onReveal,
  agentName,
  runtimeContext
}: {
  diff: NativeChatTurnDiff
  onReveal: (target: NativeChatDiffTarget) => void
  /** The agent's own name, which the Research hub puts in the summary. */
  agentName?: string
  runtimeContext?: RuntimeFileOperationArgs | null
}): React.JSX.Element {
  const hub = useNativeChatHubChangedFiles(runtimeContext)
  const count = diff.files.length
  const named = hub && agentName ? agentName : null
  const summary = named
    ? count === 1
      ? translate('components.native-chat.turnDiff.hubOne', '{{agent}} changed 1 file', {
          agent: named
        })
      : translate('components.native-chat.turnDiff.hubMany', '{{agent}} changed {{count}} files', {
          agent: named,
          count
        })
    : count === 1
      ? translate('components.native-chat.turnDiff.one', '1 changed file')
      : translate('components.native-chat.turnDiff.many', '{{count}} changed files', { count })
  return (
    <Collapsible className="text-xs text-muted-foreground">
      <div className="flex min-w-0 items-center gap-1">
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="xs" className="group min-w-0 flex-1 justify-start">
            <span className="min-w-0 truncate tabular-nums">{summary}</span>
            <DiffLineCounts added={diff.added} removed={diff.removed} />
            {diff.truncated ? (
              <span>{translate('components.native-chat.turnDiff.partial', 'Partial diff')}</span>
            ) : null}
            <ChevronRight
              aria-hidden
              className="size-4 shrink-0 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none"
            />
          </Button>
        </CollapsibleTrigger>
        {hub ? (
          <Button variant="ghost" size="xs" className="shrink-0" onClick={hub.openChanges}>
            {translate('components.native-chat.turnDiff.openChanges', 'Open Changes')}
          </Button>
        ) : null}
      </div>
      <CollapsibleContent className="mt-1 space-y-1 pl-4">
        {diff.files.map((file) => (
          <TurnDiffFileRow key={file.path} file={file} onReveal={onReveal} hub={hub} />
        ))}
      </CollapsibleContent>
    </Collapsible>
  )
}
