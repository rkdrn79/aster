import {
  ChartLine,
  ImagePlus,
  LayoutTemplate,
  MessageSquareText,
  ScrollText,
  Square
} from 'lucide-react'
import { translate } from '@/i18n/i18n'
import type { FigureStart } from './research-figure-chat-send'

/** The New figure dialog's ways to start, in the app's language. */
export function figureStartChoices(): readonly {
  id: FigureStart
  label: string
  detail: string
  icon: typeof Square
}[] {
  return [
    {
      id: 'blank',
      label: translate('research.figures.newDialog.start.blank', 'Blank'),
      detail: translate('research.figures.newDialog.start.blankDetail', 'An empty page'),
      icon: Square
    },
    {
      id: 'describe',
      label: translate('research.figures.newDialog.start.describe', 'Describe it'),
      detail: translate('research.figures.newDialog.start.describeDetail', 'Say what to draw'),
      icon: MessageSquareText
    },
    {
      id: 'method',
      label: translate('research.figures.newDialog.start.method', 'Method section'),
      detail: translate('research.figures.newDialog.start.methodDetail', 'Drawn from the paper'),
      icon: ScrollText
    },
    {
      id: 'template',
      label: translate('research.figures.newDialog.start.template', 'Template'),
      detail: translate(
        'research.figures.newDialog.start.templateDetail',
        'Transformer, CLIP, U-Net…'
      ),
      icon: LayoutTemplate
    },
    {
      id: 'image',
      label: translate('research.figures.newDialog.start.image', 'Image'),
      detail: translate(
        'research.figures.newDialog.start.imageDetail',
        'Recreate a published figure'
      ),
      icon: ImagePlus
    },
    {
      id: 'plot',
      label: translate('research.figures.newDialog.start.plot', 'Plot'),
      detail: translate('research.figures.newDialog.start.plotDetail', 'Runs, distributions, 3D'),
      icon: ChartLine
    }
  ]
}

/** The New figure dialog's submit button for each way to start. */
export function figureStartSubmitLabel(start: FigureStart): string {
  switch (start) {
    case 'blank':
      return translate('research.figures.newDialog.submit.blank', 'Create figure')
    case 'describe':
      return translate('research.figures.newDialog.submit.describe', 'Create and describe')
    case 'method':
      return translate('research.figures.newDialog.submit.method', 'Create and draw')
    case 'template':
      return translate('research.figures.newDialog.submit.template', 'Create from template')
    case 'image':
      return translate('research.figures.newDialog.submit.image', 'Create and choose image')
    case 'plot':
      return translate('research.figures.newDialog.submit.plot', 'Ask for the plot')
  }
}
