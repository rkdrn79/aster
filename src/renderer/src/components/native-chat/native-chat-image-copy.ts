import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { copyImageToClipboard } from '@/lib/clipboard-image-copy'
import { imageBlobFromSrc, imageFileName, saveBlobToComputer } from '@/lib/image-save-copy'
import { isWebClientLocation } from '@/lib/web-client-location'
import { CLIPBOARD_IMAGE_TOO_LARGE_ERROR } from '../../../../shared/clipboard-image'

/** The chat context menu offers "Copy image" for elements carrying this attribute. */
const COPY_IMAGE_SRC_SELECTOR = '[data-native-chat-copy-image-src]'

/** Full-size source to copy for an image, or undefined when it has none. */
export function copyableNativeChatImageSrc(src: string | undefined): string | undefined {
  // The web client's image clipboard write is a no-op.
  return isWebClientLocation() ? undefined : src
}

export type NativeChatCopyImage = () => Promise<Blob>

/** Captures revocable sources now; remote URLs are read only when copying is selected. */
export function readNativeChatCopyImage(
  target: EventTarget | null
): NativeChatCopyImage | undefined {
  const src =
    target instanceof Element
      ? target.closest(COPY_IMAGE_SRC_SELECTOR)?.getAttribute('data-native-chat-copy-image-src')
      : undefined
  if (!src) {
    return undefined
  }
  if (/^https?:/i.test(src)) {
    return () => imageBlobFromSrc(src)
  }
  const image = imageBlobFromSrc(src)
  // Why: a read the user never copies must not surface as an unhandled rejection.
  image.catch(() => {})
  return () => image
}

/** The file name to offer when saving the right-clicked image: its alt text, or `image`. */
export function readNativeChatImageName(target: EventTarget | null): string {
  const holder = target instanceof Element ? target.closest(COPY_IMAGE_SRC_SELECTOR) : null
  const image = holder instanceof HTMLImageElement ? holder : holder?.querySelector('img')
  return image?.alt.trim() || 'image'
}

/** Save image as… for a chat image: the dialog opens in the last folder used, first ~/Downloads. */
export async function saveNativeChatImage(image: NativeChatCopyImage, name: string): Promise<void> {
  try {
    const blob = await image()
    const result = await saveBlobToComputer(blob, imageFileName(name, blob.type))
    if (!result.canceled) {
      toast.success(
        translate('lib.imageSaveCopy.saved', 'Saved to {{path}}', { path: result.destinationPath })
      )
    }
  } catch (error) {
    toast.error(translate('lib.imageSaveCopy.saveFailed', "Couldn't save image"), {
      description: error instanceof Error ? error.message : undefined
    })
  }
}

/** Keeps an image preview open through clicks on the chat context menu. */
export function keepPreviewOpenForChatMenu(event: {
  target: EventTarget | null
  preventDefault: () => void
}): void {
  // Why: the menu portals outside the preview, so Radix counts a click on it as outside.
  if (event.target instanceof Element && event.target.closest('[data-native-chat-context-menu]')) {
    event.preventDefault()
  }
}

export async function copyNativeChatImage(image: NativeChatCopyImage): Promise<void> {
  try {
    await copyImageToClipboard(await image())
    toast.success(translate('components.native-chat.composer.imageCopied', 'Image copied'))
  } catch (error) {
    toast.error(
      translate('components.native-chat.composer.copyImageFailed', "Couldn't copy image"),
      {
        description:
          error instanceof Error && error.message === CLIPBOARD_IMAGE_TOO_LARGE_ERROR
            ? translate(
                'components.native-chat.composer.copyImageTooLarge',
                'The image is too large to copy.'
              )
            : undefined
      }
    )
  }
}
