// `skills get --full`: a guide with its references appended, built when asked rather than stored,
// so the embedded table carries each reference once.

type GuideParts = {
  readonly markdown: string
  readonly references: readonly { readonly name: string; readonly markdown: string }[]
}

export function composeFullMarkdown(guide: GuideParts): string {
  if (guide.references.length === 0) {
    return guide.markdown
  }
  const header =
    '\n\n---\n\n# Bundled references\n\n' +
    'These references belong to the version-matched guide above. Read only the documents ' +
    'named by its action gates.\n'
  const documents = guide.references
    .map(
      (reference) =>
        `\n<!-- bundled-reference: references/${reference.name}.md -->\n\n${reference.markdown.trimEnd()}\n`
    )
    .join('')
  return `${guide.markdown.trimEnd()}${header}${documents}`
}
