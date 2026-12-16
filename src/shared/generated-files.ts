// Files a tool writes and rewrites: the paper build, Aster's cache and local state, figure exports.
// One list, so the Editor, and anything else that must treat them as not hand-edited, agree.

export type GeneratedFileKind =
  | 'paper-build'
  | 'cache'
  | 'figure-export'
  | 'local-state'
  | 'synctex'

const GENERATED_FILE_RULES: readonly { kind: GeneratedFileKind; pattern: RegExp }[] = [
  { kind: 'paper-build', pattern: /(^|\/)paper\/build\// },
  { kind: 'figure-export', pattern: /(^|\/)cache\/figures\// },
  { kind: 'cache', pattern: /^\.aster\/cache\// },
  { kind: 'local-state', pattern: /^\.aster\/local\// },
  { kind: 'synctex', pattern: /\.synctex(\(busy\))?\.gz$/i }
]

/** What kind of generated file a project-relative path is, or null for one a person writes. */
export function generatedFileKind(relativePath: string): GeneratedFileKind | null {
  const path = relativePath.replace(/\\/g, '/')
  return GENERATED_FILE_RULES.find((rule) => rule.pattern.test(path))?.kind ?? null
}

export function isGeneratedFilePath(relativePath: string): boolean {
  return generatedFileKind(relativePath) !== null
}
