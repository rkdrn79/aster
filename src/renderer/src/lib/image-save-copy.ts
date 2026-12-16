import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { isGrantedMediaUrl } from '@/runtime/runtime-media-url'
import { CLIPBOARD_IMAGE_TOO_LARGE_ERROR } from '../../../shared/clipboard-image'
import { copyImageToClipboard } from './clipboard-image-copy'
import { blobToBase64 } from './image-blob-png'

type SaveResult = { canceled: true } | { canceled: false; destinationPath: string }

/**
 * The picture behind any image `src` the app shows: a URL main issued (a paired server's image,
 * read from main's cache), or a blob, data or web URL the page can fetch itself.
 */
export async function imageBlobFromSrc(src: string): Promise<Blob> {
  if (isGrantedMediaUrl(src)) {
    const read = window.api.mediaPreview?.readGrantedImage
    if (!read) {
      throw new Error('Reload this window to copy images.')
    }
    const image = await read({ mediaUrl: src })
    return new Blob([image.bytes.slice()], { type: image.mimeType })
  }
  const response = await fetch(src)
  if (!response.ok) {
    throw new Error(`Image request failed (HTTP ${response.status})`)
  }
  const blob = await response.blob()
  if (blob.type.split(';', 1)[0] === 'text/html') {
    throw new Error('The image URL returned a web page')
  }
  return blob
}

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg'
}

/** `name` with the extension its type calls for, so a saved picture opens in Preview. */
export function imageFileName(name: string, mimeType: string): string {
  const extension = EXTENSION_BY_TYPE[mimeType.split(';', 1)[0]]
  const stem = name.trim() || 'image'
  if (!extension || /\.[a-z0-9]{2,5}$/i.test(stem)) {
    return stem
  }
  return `${stem}.${extension}`
}

/** Saves bytes this page holds; the dialog opens in the last folder used (first ~/Downloads). */
export async function saveBlobToComputer(blob: Blob, suggestedName: string): Promise<SaveResult> {
  const save = window.api.mediaPreview?.saveBytes
  if (save) {
    return save({ bytes: new Uint8Array(await blob.arrayBuffer()), suggestedName })
  }
  return window.api.fs.saveDownloadedFile({
    suggestedName,
    content: await blobToBase64(blob),
    encoding: 'base64'
  })
}

/** Save image as…: the save dialog opens in the last folder used (first ~/Downloads). */
export async function saveImageFromSrc(src: string, suggestedName: string): Promise<SaveResult> {
  if (isGrantedMediaUrl(src) && window.api.mediaPreview?.saveGrantedImage) {
    return window.api.mediaPreview.saveGrantedImage({ mediaUrl: src, suggestedName })
  }
  const blob = await imageBlobFromSrc(src)
  return saveBlobToComputer(blob, imageFileName(suggestedName, blob.type))
}

function errorText(error: unknown): string | undefined {
  if (error instanceof Error && error.message === CLIPBOARD_IMAGE_TOO_LARGE_ERROR) {
    return translate('lib.imageSaveCopy.tooLarge', 'The image is too large to copy.')
  }
  return error instanceof Error ? error.message : undefined
}

/** Copy image with its toasts, for any image the app shows. */
export async function copyImageFromSrcWithToast(src: string): Promise<void> {
  try {
    await copyImageToClipboard(await imageBlobFromSrc(src))
    toast.success(translate('lib.imageSaveCopy.copied', 'Image copied'))
  } catch (error) {
    toast.error(translate('lib.imageSaveCopy.copyFailed', "Couldn't copy image"), {
      description: errorText(error)
    })
  }
}

/** Save image as… with its toasts; a cancelled dialog says nothing. */
export async function saveImageFromSrcWithToast(src: string, suggestedName: string): Promise<void> {
  try {
    const result = await saveImageFromSrc(src, suggestedName)
    if (!result.canceled) {
      toast.success(
        translate('lib.imageSaveCopy.saved', 'Saved to {{path}}', { path: result.destinationPath })
      )
    }
  } catch (error) {
    toast.error(translate('lib.imageSaveCopy.saveFailed', "Couldn't save image"), {
      description: errorText(error)
    })
  }
}
