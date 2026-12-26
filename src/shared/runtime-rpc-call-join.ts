// A read that is still waiting in a server's queue answers every identical read asked meanwhile, so
// a poll that fires again before its last round ran adds nothing to the queue. Only waiting calls
// are joined: one that already went out may have read the state before the new caller's write.

// Reads with no effect on the host. Anything that writes, starts work or answers with a stream
// stays out.
const JOINABLE_READ_METHODS: ReadonlySet<string> = new Set([
  'files.stat',
  'files.readDir',
  'files.read',
  'files.readChunk',
  'files.readPreview',
  'files.readDocPreview',
  'files.readDocPreviewChunk',
  'files.list',
  'files.listAll',
  'files.pathsExist',
  'git.status',
  'git.upstreamStatus',
  'researchWorkers.list',
  'researchGraph.list',
  'researchProposals.list',
  'researchMemory.list',
  'researchRun.watchList',
  'researchRun.status',
  'researchProject.read',
  'researchProject.runRead',
  'researchGpu.status',
  'researchCompute.status'
])

/** Keeps a key from holding a large argument; reads this long are not worth joining. */
const MAX_JOIN_KEY_LENGTH = 4096

/** The key two identical reads share, or null when the call must run on its own. */
export function runtimeRpcCallJoinKey(
  method: string,
  params: unknown,
  ...options: unknown[]
): string | null {
  if (!JOINABLE_READ_METHODS.has(method)) {
    return null
  }
  let key: string
  try {
    key = JSON.stringify([method, params ?? null, ...options.map((option) => option ?? null)])
  } catch {
    return null
  }
  return key.length <= MAX_JOIN_KEY_LENGTH ? key : null
}
