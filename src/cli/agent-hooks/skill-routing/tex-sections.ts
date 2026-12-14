// A paper kept in one main.tex has no per-section file a path glob could match, so an edit there is
// routed by the section it lands in: the nearest \section{…} above the edited text.

const HEADING = /\\(?:sub){0,2}section\*?\s*(?:\[[^\]]*\])?\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g

/** "Related Work" gives `related work` and `related-work`; LaTeX commands and labels are dropped. */
export function sectionKinds(heading: string): string[] {
  const text = heading
    .replace(/\\[a-zA-Z]+\*?(?:\{[^{}]*\})?/g, ' ')
    .replace(/[^A-Za-z0-9 -]+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
  if (!text) {
    return []
  }
  return [...new Set([text, text.replace(/ /g, '-')])]
}

/**
 * The kinds of the section an edit landed in: headings inside the new text, else the last
 * heading before where that text now sits in the file. Empty when it cannot be placed.
 */
export function texSectionKinds(fileText: string, editedTexts: readonly string[]): string[] {
  const kinds = new Set<string>()
  for (const edited of editedTexts) {
    const inside = [...edited.matchAll(HEADING)]
    if (inside.length > 0) {
      inside.forEach((match) => sectionKinds(match[1]).forEach((kind) => kinds.add(kind)))
      continue
    }
    const at = edited.trim() ? fileText.indexOf(edited) : -1
    if (at < 0) {
      continue
    }
    let nearest: string | null = null
    for (const match of fileText.slice(0, at).matchAll(HEADING)) {
      nearest = match[1]
    }
    if (nearest !== null) {
      sectionKinds(nearest).forEach((kind) => kinds.add(kind))
    }
  }
  return [...kinds]
}
