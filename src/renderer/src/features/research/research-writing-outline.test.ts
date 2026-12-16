import { describe, expect, it } from 'vitest'
import {
  blankTexComments,
  countTexWords,
  headingAtLine,
  inputTexPath,
  parseTexOutline,
  sectionSource
} from './research-writing-outline'

const PAPER = String.raw`\documentclass{article}
\usepackage{amsmath}
% a comment about nothing
\begin{document}
\title{Sparse denoisers}
\begin{abstract}
We compare a baseline denoiser with a candidate.
\end{abstract}
\section{Introduction}\label{sec:intro}
Diffusion models are slow \cite{ho2020}. We skip \emph{settled} tokens, 50\% of them.
\subsection{Related work}
Prior work merges tokens (see Table~\ref{tab:main}).
\section*{Results}
The accuracy is $0.83$ on the held-out split.
\begin{equation}
  x = y + z
\end{equation}
\input{sections/discussion}
\end{document}
\section{After the document}
`

describe('TeX outline', () => {
  it('lists sections with their lines and spans, and the input files', () => {
    const outline = parseTexOutline(PAPER)
    const headings = outline.items.filter((item) => item.kind === 'heading')
    expect(headings.map((item) => [item.command, item.title, item.line, item.endLine])).toEqual([
      ['section', 'Introduction', 9, 12],
      ['subsection', 'Related work', 11, 12],
      ['section', 'Results', 13, 18]
    ])
    expect(headings[2]).toMatchObject({ starred: true })
    expect(outline.items.at(-1)).toEqual({ kind: 'input', target: 'sections/discussion', line: 18 })
  })

  it('counts a section with its subsections, leaving out math, commands and references', () => {
    const [intro, related, results] = parseTexOutline(PAPER).items.filter(
      (item) => item.kind === 'heading'
    )
    expect(related.words).toBe(8)
    expect(intro.words).toBeGreaterThan(related.words)
    // "Results" + "The accuracy is on the held-out split" (math and the equation are not words).
    expect(results.words).toBe(8)
  })

  it('counts the words of the document body only', () => {
    expect(
      countTexWords(String.raw`\begin{document}Hello \textbf{brave} world $x^2$\end{document}`)
    ).toBe(3)
    expect(countTexWords('One two % three four\nfive \\% six')).toBe(4)
    expect(countTexWords('')).toBe(0)
  })

  it('counts Korean and accented words', () => {
    expect(countTexWords('희소 디노이저는 빠릅니다. Café déjà vu')).toBe(6)
  })

  it('keeps line numbers when it blanks comments', () => {
    const blanked = blankTexComments('a % b\nc \\% d\n% e')
    expect(blanked.split('\n').map((line) => line.length)).toEqual([5, 6, 3])
    expect(blanked).toContain('c \\% d')
  })

  it('cuts a section out for copying, and finds the section a line is in', () => {
    const outline = parseTexOutline(PAPER)
    const intro = outline.items[0]
    expect(intro.kind).toBe('heading')
    if (intro.kind === 'heading') {
      expect(sectionSource(PAPER, intro).split('\n')).toHaveLength(4)
      expect(sectionSource(PAPER, intro).startsWith('\\section{Introduction}')).toBe(true)
    }
    expect(headingAtLine(outline.items, 12)?.title).toBe('Related work')
    expect(headingAtLine(outline.items, 3)).toBeNull()
  })

  it('maps an input name to a project path beside the main file', () => {
    expect(inputTexPath('paper/main.tex', 'sections/intro')).toBe('paper/sections/intro.tex')
    expect(inputTexPath('paper/main.tex', '../shared/macros.tex')).toBe('shared/macros.tex')
    expect(inputTexPath('main.tex', 'intro')).toBe('intro.tex')
  })
})
