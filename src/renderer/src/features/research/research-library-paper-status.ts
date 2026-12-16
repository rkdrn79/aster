import { translate } from '@/i18n/i18n'
import type { PaperReadingStatus } from '../../../../shared/research/research-library'

/** A paper's reading status as the person reads it; the record keeps `unread | reading | read`. */
export function paperStatusLabel(status: PaperReadingStatus): string {
  switch (status) {
    case 'unread':
      return translate('research.library.status.unread', 'Unread')
    case 'reading':
      return translate('research.library.status.reading', 'Reading')
    case 'read':
      return translate('research.library.status.read', 'Read')
  }
}
