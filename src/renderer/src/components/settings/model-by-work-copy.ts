import { translate } from '@/i18n/i18n'
import { createLocalizedCatalog } from '@/i18n/localized-catalog'
import type { ModelWorkCategory } from '../../../../shared/model-work-categories'

type CategoryWords = { label: string; detail: string }

/** The kinds of work as a person reads them: a short name and what it covers. */
export const getModelWorkCategoryWords = createLocalizedCatalog(
  (): Record<ModelWorkCategory, CategoryWords> => ({
    orchestrate: {
      label: translate('research.modelByWork.category.orchestrate', 'Orchestrate'),
      detail: translate(
        'research.modelByWork.category.orchestrateDetail',
        'Coordinating other agents and loops'
      )
    },
    'experiment-design': {
      label: translate('research.modelByWork.category.experimentDesign', 'Experiment design'),
      detail: translate(
        'research.modelByWork.category.experimentDesignDetail',
        'Plans, metrics and pre-mortems'
      )
    },
    writing: {
      label: translate('research.modelByWork.category.writing', 'Writing'),
      detail: translate(
        'research.modelByWork.category.writingDetail',
        'Manuscript text and revisions'
      )
    },
    figures: {
      label: translate('research.modelByWork.category.figures', 'Figures'),
      detail: translate(
        'research.modelByWork.category.figuresDetail',
        'Drawing figures and the art director'
      )
    },
    analysis: {
      label: translate('research.modelByWork.category.analysis', 'Analysis'),
      detail: translate(
        'research.modelByWork.category.analysisDetail',
        'Reading Run results and logs'
      )
    },
    'review-claims': {
      label: translate('research.modelByWork.category.reviewClaims', 'Review claims'),
      detail: translate(
        'research.modelByWork.category.reviewClaimsDetail',
        'Checking numbers against their Runs'
      )
    },
    'review-cross': {
      label: translate('research.modelByWork.category.reviewCross', 'Cross review'),
      detail: translate(
        'research.modelByWork.category.reviewCrossDetail',
        'A second opinion from another provider'
      )
    },
    rebuttal: {
      label: translate('research.modelByWork.category.rebuttal', 'Rebuttal'),
      detail: translate('research.modelByWork.category.rebuttalDetail', 'Answering reviewers')
    },
    literature: {
      label: translate('research.modelByWork.category.literature', 'Literature'),
      detail: translate(
        'research.modelByWork.category.literatureDetail',
        'Reading and summarizing papers'
      )
    },
    'quick-edit': {
      label: translate('research.modelByWork.category.quickEdit', 'Quick edit'),
      detail: translate('research.modelByWork.category.quickEditDetail', 'Small fixes and renames')
    },
    synthesize: {
      label: translate('research.modelByWork.category.synthesize', 'Synthesize'),
      detail: translate(
        'research.modelByWork.category.synthesizeDetail',
        'Merging notes and results into a summary'
      )
    }
  })
)
