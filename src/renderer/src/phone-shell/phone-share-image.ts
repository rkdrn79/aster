/** True when this browser can hand a picture to the share sheet (iOS and Android browsers). */
export function canShareImageFiles(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return false
  }
  if (typeof navigator.canShare !== 'function') {
    return false
  }
  try {
    return navigator.canShare({ files: [new File([], 'image.png', { type: 'image/png' })] })
  } catch {
    return false
  }
}

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg'
}

/** `name` with the extension its type calls for, so the shared file opens in the right app. */
export function sharedImageFileName(path: string, mimeType: string): string {
  const base = path.split('/').at(-1)?.trim() || 'image'
  const extension = EXTENSION_BY_TYPE[mimeType.split(';', 1)[0]]
  return !extension || /\.[a-z0-9]{2,5}$/i.test(base) ? base : `${base}.${extension}`
}

export type ShareImageOutcome = 'shared' | 'cancelled' | 'failed'

/**
 * Opens the share sheet with the picture as a file, so "Save Image", Messages or Files take the
 * real bytes. The person closing the sheet is not a failure.
 */
export async function shareHostImage(src: string, path: string): Promise<ShareImageOutcome> {
  try {
    const blob = await (await fetch(src)).blob()
    const name = sharedImageFileName(path, blob.type)
    await navigator.share({ files: [new File([blob], name, { type: blob.type })], title: name })
    return 'shared'
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}
