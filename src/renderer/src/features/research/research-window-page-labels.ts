import { translate } from '@/i18n/i18n'
import type { ResearchWindowPage } from '../../../../shared/research-page-window'

/** A project window's page name in the app language. Literal keys, so the catalog scan sees them. */
export function researchWindowPageLabel(page: ResearchWindowPage): string {
  switch (page) {
    case 'research-chats':
      return translate('research.window.pages.chats', 'Chats')
    case 'research-experiments':
      return translate('research.window.pages.experiments', 'Experiments')
    case 'research-writing':
      return translate('research.window.pages.writing', 'Writing')
    case 'research-figures':
      return translate('research.window.pages.figures', 'Figures')
    case 'research-rebuttal':
      return translate('research.window.pages.rebuttal', 'Rebuttal')
    case 'research-library':
      return translate('research.window.pages.library', 'Library')
  }
}
