import { useRef, useState } from 'react'
import { ChevronDown, Crop, FolderOpen, ImageUp } from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import type { InspectorContext } from './research-figure-inspector-registry'
import {
  imageMimeType,
  isPhoto,
  noisePhoto,
  readImageFile,
  replacePhoto
} from './research-figure-photo'
import { encodeBase64Bytes } from '@/lib/fast-base64'
import { IMAGE_FILE_MIME_TYPES } from '../../../../shared/image-file-extensions'
import { readProjectBytes } from './research-project-images'
import { useResearchFigures } from './research-figures-store'
import { InspectorAction, InspectorChip, InspectorHeading } from './ResearchFigureInspectorParts'
import { translate } from '@/i18n/i18n'

const NOISE_LEVELS = [0, 0.25, 0.5, 0.75] as const
// Why: a placed photo is embedded in the scene, so one far past this would make every save crawl.
const PHOTO_MAX_BYTES = 32 * 1024 * 1024

/** Sends a key to Excalidraw's own container, so its action (cropping) runs with undo. */
function sendKey(key: string): void {
  document
    .querySelector('[data-research-figure-canvas] .excalidraw-container')
    ?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
}

/** Replace a photo's picture (keeping its frame), crop it, take one from the project, add noise. */
export function InspectorPhotoSection({
  context
}: {
  context: InspectorContext
}): React.JSX.Element | null {
  const input = useRef<HTMLInputElement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const photo = context.selected.find(isPhoto)
  if (!photo) {
    return null
  }
  const level = typeof photo.customData?.asterNoise === 'number' ? photo.customData.asterNoise : 0
  const run = (work: Promise<void>): void => {
    setError(null)
    work.catch((cause: unknown) => setError(cause instanceof Error ? cause.message : String(cause)))
  }
  const fromProject = (name: string, path: string): void => {
    const api = context.api()
    if (!api) {
      return
    }
    const extension = /\.[^./\\]+$/.exec(name)?.[0].toLowerCase() ?? ''
    const mimeType = imageMimeType(IMAGE_FILE_MIME_TYPES[extension] ?? '')
    if (!mimeType) {
      setError(`${name} is not a picture Aster can place.`)
      return
    }
    run(
      // Why bytes through main: a paired server's photo arrives in parallel blocks, kept here.
      readProjectBytes(context.project.owner, path, PHOTO_MAX_BYTES).then(async (bytes) => {
        await replacePhoto(
          api,
          photo.id,
          { dataURL: `data:${mimeType};base64,${encodeBase64Bytes(bytes)}`, mimeType },
          context.commit
        )
      })
    )
  }
  const pictures = useResearchFigures
    .getState()
    .listing.others.filter((entry) => entry.kind === 'image')
  return (
    <div>
      <InspectorHeading>{translate('research.figures.photo.heading', 'Photo')}</InspectorHeading>
      <div className="flex flex-wrap gap-0.5 px-2">
        <InspectorAction
          label={translate('research.figures.photo.replaceAria', 'Replace the picture…')}
          onClick={() => input.current?.click()}
        >
          <ImageUp aria-hidden /> {translate('research.figures.photo.replace', 'Replace…')}
        </InspectorAction>
        <InspectorAction
          label={translate('research.figures.photo.crop', 'Crop')}
          onClick={() => sendKey('Enter')}
        >
          <Crop aria-hidden /> {translate('research.figures.photo.crop', 'Crop')}
        </InspectorAction>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={translate(
                'research.figures.photo.pickAria',
                'Pick a picture from the project'
              )}
              className="flex h-6 items-center gap-1 rounded-md px-2 text-xs hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-4"
            >
              <FolderOpen aria-hidden /> {translate('research.figures.photo.project', 'Project')}{' '}
              <ChevronDown aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="min-w-48">
            <DropdownMenuLabel>
              {translate('research.figures.photo.beside', 'Pictures beside the figures')}
            </DropdownMenuLabel>
            {pictures.length ? (
              pictures.map((entry) => (
                <DropdownMenuItem
                  key={entry.name}
                  onSelect={() => fromProject(entry.name, `${entry.folder}/${entry.name}`)}
                >
                  {entry.name}
                </DropdownMenuItem>
              ))
            ) : (
              <DropdownMenuItem disabled>
                {translate('research.figures.photo.none', 'No pictures in {{folder}}', {
                  folder: context.project.folder
                })}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        className="hidden"
        aria-label={translate('research.figures.photo.file', 'Picture file')}
        onChange={(event) => {
          const file = event.target.files?.[0]
          const api = context.api()
          event.target.value = ''
          if (file && api) {
            run(
              readImageFile(file).then((source) => {
                if (!source) {
                  throw new Error(
                    translate(
                      'research.figures.photo.notPicture',
                      'That file is not a picture Aster can place.'
                    )
                  )
                }
                return replacePhoto(api, photo.id, source, context.commit)
              })
            )
          }
        }}
      />
      <div
        className="flex items-center gap-1 px-3 pt-2"
        role="group"
        aria-label={translate('research.figures.photo.noise', 'Noise')}
      >
        <span className="mr-1 text-xs text-muted-foreground">
          {translate('research.figures.photo.noise', 'Noise')}
        </span>
        {NOISE_LEVELS.map((entry) => (
          <InspectorChip
            key={entry}
            pressed={Math.abs(level - entry) < 0.01}
            label={`${entry * 100}%`}
            title={translate('research.figures.photo.noiseTip', 'Noise {{percent}}%', {
              percent: entry * 100
            })}
            onClick={() => {
              const api = context.api()
              if (api) {
                run(noisePhoto(api, photo.id, entry, context.commit))
              }
            }}
          />
        ))}
      </div>
      {error ? (
        <p role="alert" className="px-3 pt-1 text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  )
}
