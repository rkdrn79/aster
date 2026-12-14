// Why: each quality lane owns its command module; the harness entry point only merges them.
// Keeping the list here keeps `cli.mjs` under its line cap as lanes are added.
import * as briefCli from './research-brief-cli.mjs'
import * as qualityCli from './research-quality-cli.mjs'
import * as ratingsCli from './research-ratings-cli.mjs'
import * as proposalCli from './research-proposal-cli.mjs'
import * as organizeCli from './research-organize-cli.mjs'
import * as analysisCli from './research-analysis-cli.mjs'
import * as wandbCli from './research-wandb-cli.mjs'
import * as rebuttalCli from './research-rebuttal-cli.mjs'
import * as figuresCli from './research-figures-cli.mjs'
import * as figuresPlotCli from './research-figures-plot-cli.mjs'
import * as figuresRefsCli from './research-figures-refs-cli.mjs'
import * as figuresCarefulCli from './research-figures-careful-cli.mjs'
import * as figuresArtCli from './research-figures-art-cli.mjs'
import * as figuresEditCli from './research-figures-edit-cli.mjs'
import * as planCli from './research-plan-cli.mjs'
import * as papersCli from './research-papers-cli.mjs'
import * as writingCli from './research-writing-cli.mjs'
import * as libraryCli from './research-library-cli.mjs'
import * as logCli from './research-log-cli.mjs'
import * as rulesCli from './research-rules-cli.mjs'
import * as stateCli from './research-state-cli.mjs'
import * as modelCli from './research-model-cli.mjs'
import * as evidenceCli from './research-evidence-cli.mjs'
import * as graphCli from './research-graph-cli.mjs'
import * as memoryCli from './research-memory-cli.mjs'

export const laneClis = [
  briefCli,
  qualityCli,
  ratingsCli,
  proposalCli,
  organizeCli,
  analysisCli,
  wandbCli,
  rebuttalCli,
  figuresCli,
  figuresPlotCli,
  figuresRefsCli,
  figuresCarefulCli,
  figuresArtCli,
  figuresEditCli,
  planCli,
  papersCli,
  writingCli,
  libraryCli,
  logCli,
  rulesCli,
  stateCli,
  modelCli,
  evidenceCli,
  graphCli,
  memoryCli
]
