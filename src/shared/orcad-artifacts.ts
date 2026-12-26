/**
 * What a packaged `orcad` directory must contain, declared once: the build, the content hash
 * and the remote install probe must not keep three lists that drift.
 *
 * Order is load-bearing: the hash concatenates these files in sequence.
 *
 * Keep this file erasable-only TypeScript — build-orcad.mjs imports it directly under
 * Node's type stripping, which rejects enums, namespaces and parameter properties.
 */
// Bun-era slots only: kept so a client can still launch one for rollback (design D7.1 R5).
export const ORCAD_BUN_RUNTIME_FILENAME = 'bun-runtime'
export const ORCAD_WINDOWS_BUN_RUNTIME_FILENAME = 'bun-runtime.exe'
export const ORCAD_BUILD_TARGET_FILENAME = '.build-target'
export const ORCAD_WINDOWS_PROCESS_TREE_FILENAME = 'windows-process-tree.node'
/** native/windows-security: secure-file ACLs without spawning icacls. */
export const ORCAD_WINDOWS_SECURITY_FILENAME = 'windows-security.node'
/** native/windows-cli-launcher: cmd.exe and .ps1 shims cannot carry every argv intact. */
export const ORCAD_WINDOWS_CLI_LAUNCHER_FILENAME = 'bin/orca.exe'

export function orcadBunRuntimeFilename(target: string): string {
  return isWindowsTarget(target) ? ORCAD_WINDOWS_BUN_RUNTIME_FILENAME : ORCAD_BUN_RUNTIME_FILENAME
}

function isWindowsTarget(target: string): boolean {
  return target === 'win32' || target.startsWith('win32-')
}

/** A Node slot's server target (e.g. linux-x64-musl); `.build-target` would mark it as Bun. */
export const ORCAD_SERVER_TARGET_FILENAME = '.server-target'

/**
 * Marks a slot launched by the pinned Node runtime; its content is that runtime's
 * executableSha256 (node-runtime-pin.ts), which is how the runtime enters the version hash.
 * A Node slot must never carry `.build-target`: Bun-era selectors exit 78 on `.build-target`
 * without `bun-runtime` (design D7.1 R5).
 */
export const ORCAD_NODE_RUNTIME_MARKER_FILENAME = '.runtime-node'
/** Beside the slot dirs and shared across Orca versions (design D2): `runtimes/node-<sha256>/bin/node`. */
export const ORCAD_RUNTIMES_DIRNAME = 'runtimes'
export const ORCAD_NODE_RUNTIME_DIR_PREFIX = 'node-'
export const ORCAD_NODE_RUNTIME_POSIX_EXECUTABLE = 'bin/node'
// Upstream's own name and layout: renaming node.exe is the masquerading pattern EDR scores.
export const ORCAD_NODE_RUNTIME_WINDOWS_EXECUTABLE = 'node.exe'

export function orcadNodeRuntimeExecutable(target: string): string {
  return isWindowsTarget(target)
    ? ORCAD_NODE_RUNTIME_WINDOWS_EXECUTABLE
    : ORCAD_NODE_RUNTIME_POSIX_EXECUTABLE
}

/** Slot-relative path segments of the runtime a slot's marker names. */
export function orcadNodeRuntimeRelativePath(target: string, executableSha256: string): string[] {
  return [
    '..',
    ORCAD_RUNTIMES_DIRNAME,
    `${ORCAD_NODE_RUNTIME_DIR_PREFIX}${executableSha256}`,
    ...orcadNodeRuntimeExecutable(target).split('/')
  ]
}

/** N-API level the slot addons are built for; equals SLOT_NAPI_VERSION in the prebuild script. */
export const ORCAD_ADDON_NAPI_VERSION = 8

export const ORCAD_NODE_PTY_DIR = 'node_modules/node-pty'
export const ORCAD_CLI_ENTRY_FILENAME = 'out/cli/index.js'
export const ORCAD_CLI_PACKAGE_FILENAME = 'out/package.json'
/** The research harness CLI as one ESM file; `research harness-path` prints it on an SSH host. */
export const ORCAD_RESEARCH_HARNESS_CLI_FILENAME = 'research-harness/cli.mjs'
/**
 * The figure kit `figures run` imports, as one ESM file beside the CLI bundle (the figure script's
 * shim looks for it in the CLI's folder), and the icons, photos and illustrations it reads relative
 * to itself, laid out as in src/research-harness.
 */
export const ORCAD_RESEARCH_FIGURE_KIT_FILENAME = 'research-harness/research-figures-kit.mjs'
// BEGIN generated: orcad research vendor assets (config/scripts/generate-orcad-research-vendor-assets.mjs)
const ORCAD_RESEARCH_VENDOR_FOLDERS: readonly (readonly [string, string])[] = [
  [
    'vendor/icons/lucide',
    'LICENSE archive.svg bot.svg brain.svg camera.svg chart-column.svg chart-line.svg check.svg circle-check.svg circle-x.svg code-xml.svg copy-minus.svg database.svg dices.svg earth.svg file-archive.svg file-text.svg flame.svg flask-conical.svg folder-open.svg funnel.svg globe.svg hand-metal.svg image.svg languages.svg laptop.svg layers.svg library-big.svg lightbulb.svg lock-open.svg lock.svg merge.svg message-square.svg monitor.svg package.svg puzzle.svg repeat.svg scan-search.svg scissors.svg search.svg settings.svg snowflake.svg tag.svg target.svg thumbs-down.svg thumbs-up.svg timer.svg trophy.svg user-pen.svg user.svg video.svg volume-2.svg wrench.svg x.svg zap.svg'
  ],
  [
    'vendor/icons/noto',
    'LICENSE emoji_u1f30d.svg emoji_u1f310.svg emoji_u1f3a5.svg emoji_u1f3af.svg emoji_u1f3b2.svg emoji_u1f3c6.svg emoji_u1f44d.svg emoji_u1f44e.svg emoji_u1f464.svg emoji_u1f4a1.svg emoji_u1f4ac.svg emoji_u1f4c4.svg emoji_u1f4c8.svg emoji_u1f4ca.svg emoji_u1f4da.svg emoji_u1f4e6.svg emoji_u1f4f7.svg emoji_u1f501.svg emoji_u1f50a.svg emoji_u1f50d.svg emoji_u1f512.svg emoji_u1f513.svg emoji_u1f525.svg emoji_u1f5a5.svg emoji_u1f5bc.svg emoji_u1f5c2.svg emoji_u1f5c4.svg emoji_u1f6e0.svg emoji_u1f916.svg emoji_u1f9be.svg emoji_u1f9d1_200d_1f4bb.svg emoji_u1f9e0.svg emoji_u1f9e9.svg emoji_u1f9ea.svg emoji_u23f1.svg emoji_u2699.svg emoji_u26a1.svg emoji_u2702.svg emoji_u2705.svg emoji_u2744.svg emoji_u274c.svg'
  ],
  ['vendor/illustrations', 'SOURCES.json'],
  [
    'vendor/illustrations/carbon',
    'LICENSE data-scientist-line.svg dna-line.svg drone-line.svg electric-car-line.svg flask-line.svg globe-line.svg microscope-line.svg robot-arm-line.svg'
  ],
  [
    'vendor/illustrations/fluent',
    'LICENSE airplane.svg bicycle.svg bird.svg cat.svg dog.svg factory.svg hospital.svg house.svg microbe.svg pill.svg satellite.svg tree.svg'
  ],
  [
    'vendor/photos',
    'SOURCES.json beach.jpg bird.jpg building.jpg car.jpg cat.jpg dog.jpg flower.jpg food.jpg kitchen.jpg landscape.jpg robot.jpg street.jpg'
  ],
  [
    'vendor/photos/hd',
    'beach.jpg bird.jpg building.jpg car.jpg cat.jpg dog.jpg flower.jpg food.jpg kitchen.jpg landscape.jpg robot.jpg street.jpg'
  ]
]
// END generated: orcad research vendor assets
/** Source path (under src/research-harness) to slot path, for every vendored asset the kit reads. */
export const ORCAD_RESEARCH_VENDOR_ASSET_SOURCES: readonly { filename: string; source: string }[] =
  ORCAD_RESEARCH_VENDOR_FOLDERS.flatMap(([folder, names]) =>
    names.split(' ').map((name) => ({
      filename: `research-harness/${folder}/${name}`,
      source: `src/research-harness/${folder}/${name}`
    }))
  )
// Test files and sources stay out; these are every module the runtime path requires.
export const ORCAD_NODE_PTY_JS_ARTIFACTS = [
  'package.json',
  'lib/conpty_console_list_agent.js',
  'lib/eventEmitter2.js',
  'lib/index.js',
  'lib/interfaces.js',
  'lib/shared/conout.js',
  'lib/terminal.js',
  'lib/types.js',
  'lib/unixTerminal.js',
  'lib/utils.js',
  'lib/windowsConoutConnection.js',
  'lib/windowsPtyAgent.js',
  'lib/windowsTerminal.js',
  'lib/worker/conoutSocketWorker.js'
].map((file) => `${ORCAD_NODE_PTY_DIR}/${file}`)

/** The prebuild slot's files (config/scripts/orcad-prebuild-slot-contents.mjs), relative to build/Release. */
export function orcadNodePtySlotFiles(target: string): string[] {
  if (isWindowsTarget(target)) {
    return [
      'conpty.node',
      'conpty_console_list.node',
      'conpty/conpty.dll',
      'conpty/OpenConsole.exe',
      // node-pty's winpty backend, which it selects below Windows build 18309.
      'pty.node',
      'winpty.dll',
      'winpty-agent.exe'
    ]
  }
  return target.startsWith('darwin-') ? ['pty.node', 'spawn-helper'] : ['pty.node']
}

export function orcadNodePtyNativeArtifacts(target: string): string[] {
  return orcadNodePtySlotFiles(target).map((file) => `${ORCAD_NODE_PTY_DIR}/build/Release/${file}`)
}

export const ORCAD_PARCEL_WATCHER_ENTRY = 'node_modules/@parcel/watcher/index.js'
export const ORCAD_PARCEL_WATCHER_NATIVE = 'node_modules/@parcel/watcher/watcher.node'
export const ORCAD_EMOJI_SHORTCODE_DATASET =
  'node_modules/emojibase-data/en/shortcodes/emojibase.json'
// linear-sdk.ts loads it through createRequire, which the server bundle cannot follow.
export const ORCAD_LINEAR_SDK_ENTRY = 'node_modules/@linear/sdk/index.js'

export const ORCAD_VERSION = '0.1.0'
export const ORCAD_LAUNCHER_FILENAME = 'orcad.js'
export const ORCAD_SERVER_ENTRY_FILENAME = 'orcad-server.js'

// Equals FOREIGN_SQLITE_READER_ENTRY_FILENAME; that module is not loadable under type stripping.
export const ORCAD_FOREIGN_SQLITE_READER_ENTRY = 'foreign-sqlite-reader-entry.js'
/** Worker thread that runs workspace port detection's probe commands off the event loop. */
export const ORCAD_PORT_SCAN_COMMAND_WORKER_ENTRY = 'port-scan-command-worker-entry.js'
// Equals AI_VAULT_SERVICE_ENTRY_FILENAME: the forked child that lists agent sessions.
export const ORCAD_SESSION_SCANNER_SERVICE_ENTRY = 'session-scanner-service-entry.js'
// Equals COMPUTER_SIDECAR_ENTRY_FILENAME, and the desktop's out/main entry name.
export const ORCAD_COMPUTER_SIDECAR_ENTRY = 'computer-sidecar.js'
/** Plain scripts, one copy for every target: each platform's sidecar runs only its own. */
export const ORCAD_COMPUTER_USE_RUNTIME_ARTIFACTS = [
  'computer-use-linux/runtime.py',
  'computer-use-windows/runtime.ps1'
] as const

// Kept here because build-orcad.mjs imports this manifest directly under Node type stripping.
export const ORCAD_RIPGREP_ARTIFACTS = [
  'ripgrep/linux-x64/rg',
  'ripgrep/linux-arm64/rg',
  'ripgrep/darwin-x64/rg',
  'ripgrep/darwin-arm64/rg',
  'ripgrep/win32-x64/rg.exe',
  'ripgrep/win32-arm64/rg.exe'
] as const

/** Only the target's own ripgrep ships (design D2); both libcs share one static build. */
export function orcadRipgrepArtifact(target: string): string {
  const [platform, arch] = target.split('-')
  const artifact = ORCAD_RIPGREP_ARTIFACTS.find((candidate) =>
    candidate.startsWith(`ripgrep/${platform}-${arch}/`)
  )
  if (!artifact) {
    throw new Error(`orcad ships no ripgrep for ${target}`)
  }
  return artifact
}

/** Packaging-only references; deployed slots still contain their own verified binary. */
export function orcadTemplatePackagedRipgrep(
  schemaVersion: number,
  target: string,
  reference: unknown
): string | null {
  if (reference === undefined) {
    return null
  }
  if (schemaVersion !== 4 || reference !== true || target.startsWith('darwin-')) {
    throw new Error(`Invalid packaged ripgrep reference for ${target}`)
  }
  return orcadRipgrepArtifact(target)
}

export const ORCAD_RIPGREP_LICENSE_ARTIFACTS = [
  'ripgrep/licenses/JEMALLOC-COPYING',
  'ripgrep/licenses/LICENSE-MIT',
  'ripgrep/licenses/LLVM-LIBUNWIND-LICENSE.TXT',
  'ripgrep/licenses/MUSL-COPYRIGHT',
  'ripgrep/licenses/PCRE2-LICENCE.md',
  'ripgrep/licenses/README.md',
  'ripgrep/licenses/RUST-CRATE-NOTICES.txt',
  'ripgrep/licenses/SLJIT-LICENSE',
  'ripgrep/licenses/UNLICENSE'
] as const

/**
 * orcad's figure renderer (src/main/research/figure-host): previews with the desktop closed. The
 * worker bundles Excalidraw's export and happy-dom; resvg's WASM and the faces figure text is set
 * in sit beside it, each copied from the repo path named here.
 */
export const ORCAD_FIGURE_HOST_WORKER_ENTRY = 'figure-host-worker.js'
export const ORCAD_FIGURE_HOST_DIR = 'figure-host'
export const ORCAD_FIGURE_HOST_WASM = `${ORCAD_FIGURE_HOST_DIR}/resvg.wasm`
export const ORCAD_FIGURE_HOST_FONTS_DIR = `${ORCAD_FIGURE_HOST_DIR}/fonts`
const EXCALIDRAW_FONTS = 'node_modules/@excalidraw/excalidraw/dist/prod/fonts'
const HOST_FONTS = 'src/main/research/figure-host/fonts'
const PAPER_FONTS = 'src/renderer/src/assets/fonts/paper'
// Why Nunito and Excalifont from this repo: Excalidraw ships each as subsets by script, and resvg
// takes the first file of a family and falls back to any other family for what it lacks, so each is
// one TrueType here, its subsets merged by fontTools (glyphs and metrics unchanged). resvg also
// cannot read Excalidraw's Nunito WOFF2 files at all.
const hostFont = (name: string, source: string): { filename: string; source: string } => ({
  filename: `${ORCAD_FIGURE_HOST_FONTS_DIR}/${name}`,
  source: `${source}/${name}`
})
export const ORCAD_FIGURE_HOST_ASSET_SOURCES: readonly { filename: string; source: string }[] = [
  { filename: ORCAD_FIGURE_HOST_WASM, source: 'node_modules/@resvg/resvg-wasm/index_bg.wasm' },
  { filename: `${ORCAD_FIGURE_HOST_DIR}/NOTICES.txt`, source: `${HOST_FONTS}/NOTICES.txt` },
  hostFont('LiberationSans-Regular.woff2', `${EXCALIDRAW_FONTS}/Liberation`),
  hostFont('Nunito-Regular.ttf', HOST_FONTS),
  hostFont('Excalifont-Regular.ttf', HOST_FONTS),
  hostFont('Virgil-Regular.woff2', `${EXCALIDRAW_FONTS}/Virgil`),
  hostFont('CascadiaCode-Regular.woff2', `${EXCALIDRAW_FONTS}/Cascadia`),
  hostFont('lmroman10-regular.otf', PAPER_FONTS),
  hostFont('texgyretermes-regular.otf', PAPER_FONTS),
  hostFont('GUST-FONT-LICENSE.txt', PAPER_FONTS),
  hostFont('OFL.txt', HOST_FONTS)
]

/** The skill plugin native-chat agents load by path; mirrors resources/native-chat-visuals. */
export const ORCAD_NATIVE_CHAT_VISUALS_ARTIFACTS = [
  'native-chat-visuals/.claude-plugin/plugin.json',
  'native-chat-visuals/skills/orca-chat-visuals/SKILL.md'
] as const

export type OrcadArtifact = {
  filename: string
  /**
   * Absence is a degradation, not a torn install, so the remote probe must not require it.
   * The agent-browser binary is the only one: `resolveOrcadBrowserProvider` already answers
   * "no headless browser" when it is missing, and it is named per platform-arch anyway.
   */
  optional?: boolean
}

export const ORCAD_ARTIFACTS: readonly OrcadArtifact[] = [
  { filename: ORCAD_CLI_ENTRY_FILENAME },
  { filename: ORCAD_CLI_PACKAGE_FILENAME },
  // Agents on the host record Experiments and Runs with it; the desktop's copy is not reachable there.
  { filename: ORCAD_RESEARCH_HARNESS_CLI_FILENAME },
  // `figures run` on a server: the kit the figure script imports, and the assets it reads.
  { filename: ORCAD_RESEARCH_FIGURE_KIT_FILENAME },
  ...ORCAD_RESEARCH_VENDOR_ASSET_SOURCES.map(({ filename }) => ({ filename })),
  { filename: ORCAD_LAUNCHER_FILENAME },
  { filename: ORCAD_SERVER_ENTRY_FILENAME },
  // Forked so a native @parcel/watcher fault kills the child, not the server.
  { filename: 'parcel-watcher-process-entry.js' },
  // Forked so PTYs outlive the runtime process; its absence makes every restart destructive.
  { filename: 'daemon-entry.js' },
  { filename: 'profile-state-writer-worker-entry.js' },
  { filename: 'profile-state-backup-worker-entry.js' },
  // Worker thread that reads other apps' SQLite (the OpenCode binder and history) off the event loop.
  { filename: ORCAD_FOREIGN_SQLITE_READER_ENTRY },
  { filename: ORCAD_PORT_SCAN_COMMAND_WORKER_ENTRY },
  // Forked so transcript parsing stays off the server's event loop; session search stays in-process.
  { filename: ORCAD_SESSION_SCANNER_SERVICE_ENTRY },
  // Worker threads the account services start: CLI probes off the event loop, Claude account setup.
  { filename: 'worker-thread-child-process-entry.js' },
  { filename: 'claude-profile-setup-worker-entry.js' },
  // Dictation's worker thread; it loads the recognizer `orca serve` names (#31174).
  { filename: 'stt-worker.js' },
  // `orca computer` forks it; it finds the platform runtimes below beside itself (#31777).
  { filename: ORCAD_COMPUTER_SIDECAR_ENTRY },
  ...ORCAD_COMPUTER_USE_RUNTIME_ARTIFACTS.map((filename) => ({ filename })),
  // Target-specific even when the JavaScript bundle is shared across packaged slots.
  { filename: ORCAD_SERVER_TARGET_FILENAME },
  // orcad never depends on a host runtime or host-installed native module.
  { filename: ORCAD_NODE_RUNTIME_MARKER_FILENAME },
  { filename: ORCAD_PARCEL_WATCHER_ENTRY },
  { filename: ORCAD_PARCEL_WATCHER_NATIVE },
  { filename: ORCAD_EMOJI_SHORTCODE_DATASET },
  { filename: ORCAD_LINEAR_SDK_ENTRY },
  ...ORCAD_NODE_PTY_JS_ARTIFACTS.map((filename) => ({ filename })),
  ...ORCAD_RIPGREP_LICENSE_ARTIFACTS.map((filename) => ({ filename })),
  ...ORCAD_NATIVE_CHAT_VISUALS_ARTIFACTS.map((filename) => ({ filename })),
  // Worker thread that draws figure previews with the desktop closed, and what it reads.
  { filename: ORCAD_FIGURE_HOST_WORKER_ENTRY },
  ...ORCAD_FIGURE_HOST_ASSET_SOURCES.map(({ filename }) => ({ filename }))
]

/** Written after the artifacts, so it is never an input to its own hash. */
export const ORCAD_VERSION_FILENAME = '.version'
/**
 * The slot's function fingerprint: its content hash without the release stamps (version, commit).
 * Beside `.version` and outside the artifact list, so a host that lacks it still installs whole.
 */
export const ORCAD_FINGERPRINT_FILENAME = '.fingerprint'
export const ORCAD_TEMPLATE_MANIFEST_FILENAME = 'orcad-template.json'
export const ORCAD_TEMPLATE_TARGETS_DIR = 'targets'

/** Written last by the installer; its absence means a torn install. */
export const ORCAD_INSTALL_COMPLETE_FILENAME = '.install-complete'

/** Every file a `target` slot ships, in hash order; `target` is `<os>-<arch>[-<libc>]`. */
export function orcadArtifactFilenames(target: string): string[] {
  const filenames = ORCAD_ARTIFACTS.filter((artifact) => !artifact.optional).map(
    (artifact) => artifact.filename
  )
  filenames.push(...orcadNodePtyNativeArtifacts(target), orcadRipgrepArtifact(target))
  if (isWindowsTarget(target)) {
    filenames.push(
      ORCAD_WINDOWS_PROCESS_TREE_FILENAME,
      ORCAD_WINDOWS_SECURITY_FILENAME,
      ORCAD_WINDOWS_CLI_LAUNCHER_FILENAME
    )
  }
  return filenames
}

/** Files shared by every template target; the rest live under `targets/<target>/`. */
export function orcadTemplateCommonFilenames(): string[] {
  return ORCAD_ARTIFACTS.filter(
    (artifact) =>
      !artifact.optional &&
      artifact.filename !== ORCAD_SERVER_TARGET_FILENAME &&
      artifact.filename !== ORCAD_NODE_RUNTIME_MARKER_FILENAME &&
      artifact.filename !== ORCAD_PARCEL_WATCHER_NATIVE
  ).map((artifact) => artifact.filename)
}

/** Files stored under the template's `targets/<target>/`, at their slot-relative paths. */
export function orcadTemplateTargetFilenames(target: string): string[] {
  const common = new Set(orcadTemplateCommonFilenames())
  return orcadArtifactFilenames(target).filter((filename) => !common.has(filename))
}
