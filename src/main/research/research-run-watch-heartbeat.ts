import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getCanonicalUserDataPath } from '../persistence/loading-store/user-data-path'

// How long Aster was away: a heartbeat file the watch service touches while it runs, so the pass
// after a start can tell a restart, a closed app or a sleeping machine from an ordinary tick.

/** When the last pass ran in this process; the first pass after a start asks the file. */
let lastPassMs: number | null = null
let heartbeatWrittenMs = 0
const HEARTBEAT_EVERY_MS = 60_000

function heartbeatPath(): string {
  return join(getCanonicalUserDataPath(), 'research', 'run-watches.heartbeat')
}

async function readHeartbeat(): Promise<number | null> {
  try {
    const at = Date.parse((await readFile(heartbeatPath(), 'utf8')).trim())
    return Number.isFinite(at) ? at : null
  } catch {
    return null
  }
}

async function writeHeartbeat(nowMs: number): Promise<void> {
  if (nowMs - heartbeatWrittenMs < HEARTBEAT_EVERY_MS) {
    return
  }
  heartbeatWrittenMs = nowMs
  try {
    await mkdir(dirname(heartbeatPath()), { recursive: true })
    await writeFile(heartbeatPath(), `${new Date(nowMs).toISOString()}\n`)
  } catch {
    // Without it a restart cannot tell it was away; wake-ups then follow the mode as usual.
  }
}

/** Milliseconds since the previous pass (this process's, else the last one any process wrote); null when unknown. */
export async function researchWatchGapSinceLastPass(nowMs: number): Promise<number | null> {
  const previous = lastPassMs ?? (await readHeartbeat())
  lastPassMs = nowMs
  void writeHeartbeat(nowMs)
  return previous === null ? null : nowMs - previous
}
