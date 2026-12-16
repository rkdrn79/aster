// How big a text file may be before the Editor stops opening it by itself. The numbers come from
// opening files of growing size in the real Editor (docs/ASTER-DETAILS-TOOLS.md, round 2): up to
// 20 MB the text is on screen in under half a second, scrolling stays at 9-11 ms per frame, and a
// typed key shows within 50 ms. At 30 MB a key takes about 65 ms and at 45 MB about 100 ms.

/** From here the Editor asks first: the file opens read-only after "Load anyway". */
export const LARGE_FILE_ASK_BYTES = 20 * 1024 * 1024
/** From here it does not open at all; the hosts refuse a read past this anyway. */
export const LARGE_FILE_REFUSE_BYTES = 50 * 1024 * 1024

export type LargeFileState = 'ask' | 'refused' | 'allowed'

export type LargeFileInfo = { size: number; state: LargeFileState }

/** Null for a file the Editor opens as usual. `allowed` is the person's "Load anyway". */
export function largeFileInfo(size: number, allowed: boolean): LargeFileInfo | null {
  if (size >= LARGE_FILE_REFUSE_BYTES) {
    return { size, state: 'refused' }
  }
  if (size >= LARGE_FILE_ASK_BYTES) {
    return { size, state: allowed ? 'allowed' : 'ask' }
  }
  return null
}
