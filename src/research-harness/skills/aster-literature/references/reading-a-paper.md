---
summary: Explain or mine a supplied paper section by section, with a coverage ledger and a verbatim quote behind each number.
when: The person supplies a paper, PDF, arXiv link or excerpt to explain, summarise, or mine for claims, numbers or baselines.
triggers:
  paths: ['**/.aster/library/**', '**/library/papers/*.pdf', '**/papers/*.pdf']
  kinds: [paper, reading]
  prompt:
    [
      explain this paper,
      explain the paper,
      walk me through the paper,
      summarize this paper,
      summarise this paper,
      paper walkthrough,
      read this pdf,
      read the paper,
      section by section,
      what does this paper claim,
      quote the number,
      official code for this paper,
      explain this arxiv,
      skimmed the abstract,
      official code for,
      what does the paper say,
      what does table
    ]
  ko: [논문 설명, 이 논문 설명, 논문 읽어, 논문 쉽게, 논문 요약, 논문 pdf, 섹션별로, 이 논문 해설]
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-paper-learning @2ab733f (MIT, (c) 2026 oh-my-hermes contributors) and the verbatim-quote rule of NousResearch/hermes-agent skills/research/grounded-citations @5feb54a (MIT, (c) 2025 Nous Research); rewritten for Aster. -->

# Reading a paper

## Why

A summary of an abstract passes for a summary of a paper, long papers get shrunk to a few lines, and numbers get restated from memory. Each of these ends up in the manuscript or in a baseline table as a "fact". Keeping a ledger of what was actually read, and a quote behind every number, keeps the explanation honest and checkable.

## Do

1. Ask the explanation level before the first chunk, unless the person already gave one: very easy, moderate or expert. Also ask the output language when it differs from the paper's. A level changes vocabulary, analogies and depth of critique; it never removes a claim, an equation, a figure or a limitation.
2. Check whether the paper is already in the project Library (`.aster/library/papers/`, or the `[in Library]` mark in `papers search` output) before fetching anything.
3. Record the source state and keep it visible: metadata only, excerpt, extracted text, or full text. An abstract is not the paper, and a pasted excerpt supports only an excerpt explanation until the rest is read.
4. Pick the readable form: the Library PDF, `arxiv.org/html/<id>` when it exists, or the PDF extracted to text. Huggingface.co serves a markdown rendering at `huggingface.co/papers/<id>.md` and linked code and project pages at `huggingface.co/api/papers/<id>`; that is a public service with no SLA, so cache what you use. A page that comes back empty is missing, not read.
5. For a paper longer than one read window, plan numbered page or line ranges first, walk them in order, and mark each one covered.
6. Explain section by section. End each chunk with covered / next / missing, never with "done", until the ledger is complete.
7. For every claim, number, equation or table value you pass on, give a quote that appears literally in the text you read, with its page or section anchor. If you cannot find the quote, say the value is unconfirmed. Never restate a number from memory or round it.
8. Close with a not-observed list: figure content (no OCR), proofs, reproduction of results, and whether the cited works say what the paper says they say.
9. When a paper matters to the project (a baseline, the closest prior method), ask the person to keep it: `node H/cli.mjs library add --arxiv <id> --why "closest prior method for <claim>"`.
10. Hand off: citing it in the manuscript goes through the citation steps and `writing bib`; choosing it as a baseline goes to aster-experiment-design; writing about it is aster-writing.

## Do not

- Present an abstract-only read as a full explanation.
- Compress away equations, limitations or reproducibility notes to keep the answer short.
- Claim that results were reproduced, a proof checked or figures read unless you did it.
- Download PDFs into the Library or edit its files yourself.

## Checklist

- [ ] Level (and language) stated before the first chunk.
- [ ] Source state written down; each chunk ends with covered / next / missing.
- [ ] Every number and claim carries a literal quote and an anchor.
- [ ] A not-observed list is part of the final answer.
- [ ] The official code link, if any, comes from a page you opened, not from memory.

## Good / bad

- Bad: "The paper reports about 80% accuracy on ImageNet."
- Good: "Table 2, row 4: 'top-1 accuracy 79.8' (p. 6). Source state: full text, pp. 1 to 9 read; the appendix is missing."

## Recovery

- Only metadata is available: prepare the outline from it, label it metadata only, and ask for the PDF or an excerpt.
- Text extraction returns garbage or empty pages: list those pages as missing; ask for another copy rather than guessing.
- Context runs short: keep the ledger (covered / next / missing) in the reply, continue chunk by chunk, and put the open items in `node H/cli.mjs state note --section open-questions --text "<what is unread>"`.
- The person asks for validation, a proof check or a reproduction: those are separate jobs with their own evidence; say what is not yet observed.
