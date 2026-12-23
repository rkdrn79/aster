// Keeps a harness command from outliving whoever waits for it. A hook that gives up on
// `state brief` kills its process group (src/cli/agent-hooks/hook-services.ts); these cover the
// rest: a command past its hard deadline ends itself, and so does one whose parent went away.

const PARENT_CHECK_MS = 500

/** Ends the process `ms` from now if it is still running then (its timer never keeps it alive). */
export function exitAfter(ms, label) {
  const timer = setTimeout(() => {
    process.stderr.write(`[aster] ${label} gave up after ${ms} ms\n`)
    process.exit(124)
  }, ms)
  timer.unref()
}

/**
 * Ends the process once its parent is gone: on POSIX an orphan is re-parented (to init or a
 * subreaper), so a changed parent PID means nobody reads this output any more.
 */
export function exitWithParent() {
  const parent = process.ppid
  if (process.platform === 'win32' || parent <= 1) {
    return
  }
  const timer = setInterval(() => {
    if (process.ppid !== parent) {
      process.exit(129)
    }
  }, PARENT_CHECK_MS)
  timer.unref()
}

/** Exits once stdout and stderr have taken everything written so far. */
export async function exitWhenFlushed() {
  await Promise.all(
    [process.stdout, process.stderr].map(
      (stream) => new Promise((resolve) => stream.write('', () => resolve()))
    )
  )
  process.exit()
}
