import { describe, expect, it } from 'vitest'
import {
  parseRebuttalMeta,
  newRebuttalMeta
} from '../../../research-harness/research-rebuttal-model.mjs'
import { buildFigureCriticPrompt } from './figure-critic-prompt'
import { researchLoopPrompt } from './loop-prompt'
import { buildWritingPdfRevisionPrompt } from './pdf-revision-prompt'
import { buildReviewerOpenPrompt, reviewerBrief } from './rebuttal-reviewer-prompts'
import { sampleJudgePrompt } from './sample-judge-prompt'
import { RESEARCH_SKILLS } from './skill-pointers'
import { buildWorkbenchTaskPacket } from './workbench-task-packet'

// The worker prompts moved here so the desktop and the host that starts a worker write the same
// text. These pin that they build with nothing but shared code (no renderer, no desktop state).

describe('worker prompts, built without a desktop', () => {
  it('names the skills a worker runs under', () => {
    expect(RESEARCH_SKILLS.figures).toBe('aster-figures')
    expect(RESEARCH_SKILLS.loop).toBe('aster-research-loop')
  })

  it('writes the art director’s brief for one figure', () => {
    const prompt = buildFigureCriticPrompt({ slug: 'fig-teaser', title: null })
    expect(prompt).toContain('Be the art director for the figure fig-teaser')
    expect(prompt).toContain('aster orchestration reply')
  })

  it('writes the loop contract from the harness location', () => {
    const prompt = researchLoopPrompt(
      {
        directory: '/h',
        cli: '/h/cli.mjs',
        loopSkill: '/h/loop/SKILL.md',
        coreSkill: '/h/skills/aster-core/SKILL.md',
        designSkill: '/h/skills/aster-experiment-design/SKILL.md',
        verifySkill: '/h/verify/SKILL.md'
      },
      {
        experiment: 'lr',
        objective: 'o',
        metric: 'acc',
        direction: 'minimize',
        maxRuns: 2,
        maxHours: 1,
        maxParallel: 1,
        gpuPolicy: 'p'
      },
      'objective-1'
    )
    expect(prompt).toContain('acc, lower is better')
    expect(prompt).toContain('1 run at a time')
  })

  it('writes the sample judge’s task for a pairwise comparison', () => {
    const run = (ref: string) => ({
      ref,
      experiment: 'lr',
      name: ref,
      outputsPath: `/p/${ref}/outputs.jsonl`
    })
    const prompt = sampleJudgePrompt({
      cli: '/h/cli.mjs',
      provider: 'claude-code',
      rubric: null,
      rubricIssue: 'The brief of lr names no rubric.',
      target: { mode: 'pairwise', a: run('lr/run-1'), b: run('lr/run-2') }
    })
    expect(prompt).toContain('--against lr/run-1')
    expect(prompt).toContain('--judge-provider claude-code')
  })

  it('writes a simulated reviewer’s brief from the review and where the rebuttal lives', () => {
    const meta = parseRebuttalMeta({
      ...newRebuttalMeta({
        name: 'ICLR',
        slug: 'iclr',
        venue: 'ICLR',
        now: '2026-12-01T00:00:00.000Z'
      }),
      reviewers: [{ id: 'R1', label: 'Reviewer A', rating: '4', confidence: '5' }]
    })
    const snapshot = {
      bundle: { meta, points: [], clusters: [], promises: [] },
      reviews: { R1: 'The baseline is missing.' },
      followUps: [],
      folderPath: '/home/me/proj/.aster/rebuttal/iclr'
    }
    expect(reviewerBrief(snapshot, 'R1').join('\n')).toContain('/home/me/proj/.aster/rebuttal/iclr')
    expect(buildReviewerOpenPrompt(snapshot, 'R1')).toContain('The baseline is missing.')
  })

  it('writes a PDF revision from the paths alone', () => {
    const prompt = buildWritingPdfRevisionPrompt(
      {
        workspacePath: '/p',
        pdfFile: { relativePath: 'paper/main.pdf' },
        mainTeXFile: { relativePath: 'paper/main.tex' }
      },
      { text: 'Our method', pageNumber: 2 },
      'Shorten it'
    )
    expect(prompt).toContain('paper/main.pdf')
    expect(prompt).toContain('Shorten it')
  })

  it('writes the Workbench task packet for an approved proposal', () => {
    const packet = buildWorkbenchTaskPacket({
      proposal: {
        id: 'proposal-1',
        at: '2026-12-15T00:00:00.000Z',
        experiment: 'lora',
        title: 'Add warmup',
        rationale: 'Spikes early.',
        command: 'python train.py',
        cwd: null,
        configChanges: null,
        findings: [],
        runs: [],
        state: 'approved',
        decision: null,
        launchedRun: null,
        needsCode: true,
        handoff: null
      },
      experimentName: 'LoRA',
      harness: { cli: '/h/cli.mjs', projectPath: '/p' },
      findings: [],
      runName: (reference) => reference
    })
    expect(packet).toContain('Add warmup')
    expect(packet).toContain('proposal launched --experiment lora --id proposal-1')
  })
})
