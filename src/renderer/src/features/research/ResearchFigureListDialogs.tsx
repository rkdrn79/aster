import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { figureSlug, isFigureSlug } from '../../../../research-harness/research-figures-model.mjs'

export type RenameRequest = {
  slug: string
  title: string | null
  /** The figure's own folder. */
  folder: string
  /** Whether the paper holds a published copy, which the rename carries along. */
  published: boolean
  /** Manuscript lines that include it, and the manuscript's file name for the message. */
  usages: readonly number[]
  manuscript: string | null
}

/** Rename: the human title, the file name it gives, and the manuscript lines to update. */
export function ResearchFigureRenameDialog({
  request,
  taken,
  onClose,
  onRename
}: {
  request: RenameRequest
  taken: ReadonlySet<string>
  onClose: () => void
  onRename: (next: {
    slug: string
    title: string | null
    updateManuscript: boolean
  }) => Promise<string | null>
}): React.JSX.Element {
  const [title, setTitle] = useState(request.title ?? request.slug)
  const [file, setFile] = useState<string | null>(null)
  const [update, setUpdate] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const slug = file ?? figureSlug(title)
  const problem = !isFigureSlug(slug)
    ? translate(
        'research.figures.rename.badName',
        'Use letters, digits and dashes for the file name.'
      )
    : slug !== request.slug && taken.has(slug)
      ? translate('research.figures.rename.taken', 'A figure named {{slug}} already exists.', {
          slug
        })
      : null
  const manuscriptName =
    request.manuscript?.split('/').pop() ??
    translate('research.figures.rename.manuscriptFallback', 'the manuscript')

  async function submit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    if (problem || busy) {
      return
    }
    setBusy(true)
    const failure = await onRename({
      slug,
      title: title.trim() && title.trim() !== slug ? title.trim() : null,
      updateManuscript: update
    })
    setBusy(false)
    setError(failure)
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{translate('research.figures.rename.title', 'Rename figure')}</DialogTitle>
          <DialogDescription>
            {translate(
              'research.figures.rename.body',
              'The title is what you see here; the file name is what the paper includes.'
            )}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <div className="space-y-2">
            <Label htmlFor="figure-rename-title">
              {translate('research.figures.rename.titleLabel', 'Title')}
            </Label>
            <Input
              id="figure-rename-title"
              autoFocus
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="figure-rename-file">
              {translate('research.figures.rename.fileLabel', 'File name')}
            </Label>
            <Input
              id="figure-rename-file"
              value={slug}
              aria-invalid={problem ? true : undefined}
              onChange={(event) => setFile(event.target.value.trim())}
            />
            <p
              className={problem ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}
              role={problem ? 'alert' : undefined}
            >
              {problem ??
                translate(
                  'research.figures.rename.files',
                  '{{slug}}.excalidraw, with its .svg, .pdf and script, and the paper’s copy',
                  { slug }
                )}
            </p>
          </div>
          {request.usages.length && slug !== request.slug ? (
            <div className="flex items-start gap-2">
              <Checkbox
                id="figure-rename-update"
                checked={update}
                onCheckedChange={(value) => setUpdate(value === true)}
              />
              <label htmlFor="figure-rename-update" className="text-sm leading-snug">
                {translate(
                  'research.figures.rename.updateLines',
                  'Also update {{count}} \\includegraphics lines in {{file}} (line {{lines}})',
                  {
                    count: request.usages.length,
                    file: manuscriptName,
                    lines: request.usages.join(', '),
                    defaultValue_one:
                      'Also update {{count}} \\includegraphics line in {{file}} (line {{lines}})'
                  }
                )}
              </label>
            </div>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              {translate('research.figures.rename.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={Boolean(problem) || busy}>
              {busy
                ? translate('research.figures.rename.renaming', 'Renaming…')
                : translate('research.figures.rename.submit', 'Rename')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Delete asks when the paper uses the figure or holds a copy; otherwise Undo is enough. */
export function ResearchFigureDeleteDialog({
  title,
  usages,
  manuscript,
  paperCopy,
  onClose,
  onDelete
}: {
  title: string
  usages: readonly number[]
  manuscript: string | null
  /** The paper's published copy, or null when the figure's own PDF is what the paper reads. */
  paperCopy: string | null
  onClose: () => void
  onDelete: (removePaperCopy: boolean) => void
}): React.JSX.Element {
  const [removeCopy, setRemoveCopy] = useState(false)
  const file =
    manuscript?.split('/').pop() ??
    translate('research.figures.delete.manuscriptFallback', 'The manuscript')
  const included = usages.length
    ? `${translate('research.figures.delete.includes', '{{file}} includes it on line {{lines}}.', {
        file,
        lines: usages.join(', ')
      })} `
    : ''
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {translate('research.figures.delete.title', 'Delete “{{title}}”?', { title })}
          </DialogTitle>
          <DialogDescription>
            {paperCopy
              ? `${included}${translate(
                  'research.figures.delete.keepsCopy',
                  'Its working files move to the project trash; the paper keeps {{path}}, so it still builds.',
                  { path: paperCopy }
                )}`
              : `${included}${translate(
                  'research.figures.delete.breaksPaper',
                  'The paper will not build until you remove those lines. Its files move to the project trash, and you can undo right after.'
                )}`}
          </DialogDescription>
        </DialogHeader>
        {paperCopy ? (
          <div className="flex items-start gap-2">
            <Checkbox
              id="figure-delete-paper-copy"
              checked={removeCopy}
              onCheckedChange={(value) => setRemoveCopy(value === true)}
            />
            <label htmlFor="figure-delete-paper-copy" className="text-sm leading-snug">
              {translate('research.figures.delete.alsoCopy', 'Also delete {{path}}', {
                path: paperCopy
              })}
              {usages.length
                ? ` ${translate(
                    'research.figures.delete.alsoCopyBreaks',
                    '(the paper will not build until those lines go)'
                  )}`
                : ''}
            </label>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            {translate('research.figures.rename.cancel', 'Cancel')}
          </Button>
          <Button variant="destructive" autoFocus onClick={() => onDelete(removeCopy)}>
            {translate('research.figures.delete.submit', 'Delete')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
