import { translate } from '@/i18n/i18n'

// Plain-language messages several Figures files show; one place keeps the words the same.

export function figuresFolderUnknownText(): string {
  return translate('research.figures.actions.folderUnknown', 'The figures folder is not known yet.')
}

export function figureFileNameHintText(): string {
  return translate(
    'research.figures.rename.badName',
    'Use letters, digits and dashes for the file name.'
  )
}

export function figureDidNotOpenText(): string {
  return translate(
    'research.figures.requests.didNotOpen',
    'The new figure did not open. Open it from the list and try again.'
  )
}

/** What the paper's copy of the figure is doing, as one plain sentence. */
export function paperCopyText(copyState: string, copyPath: string): string {
  return copyState === 'outdated'
    ? translate('research.figures.ui.FigureUseInPaper.9aa97fdb', 'Paper copy outdated')
    : copyState === 'missing'
      ? translate('research.figures.ui.FigureUseInPaper.42ead6f1', 'Paper copy missing')
      : copyState === 'current'
        ? translate(
            'research.figures.ui.FigureUseInPaper.6fee4e8c',
            'Paper copy up to date · {{value0}}',
            { value0: copyPath }
          )
        : translate(
            'research.figures.ui.FigureUseInPaper.a7cc2aea',
            'Not in the paper yet · Insert copies the PDF to {{value0}}',
            { value0: copyPath }
          )
}
