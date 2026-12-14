---
name: aster-literature
description: "Finds, reads and cites papers through the project's Library and records. Use when searching related work, adding BibTeX that must be real, explaining a paper, checking a disputed claim or keeping reading notes (관련 연구 검색, 인용, 논문 읽기). Not for writing the related-work text (aster-writing)."
metadata:
  display-name: Aster literature
  short-description: Find, read and cite papers without inventing any
---

# Literature

Follow `aster-core` too: `H` below is the harness folder it explains. Aster's Library is the project's paper store (`.aster/library/`, bibliography `paper/references.bib`); this skill finds, reads and verifies papers, and the person decides what goes into the Library.

## Rules

- Never write a reference, DOI or BibTeX entry from memory. Every entry comes from a record you fetched (DOI, arXiv, publisher page); an unconfirmed source becomes `\cite{TODO:what-it-must-show}`.
- A resolving DOI proves nothing: title, first author and year must match the entry, and the paper must support the sentence that cites it.
- Every candidate paper comes from a search result returned in this request. A listing is not a read: abstract, method and claims stay unclaimed until you open the paper.
- Every number or claim you pass on from a paper carries a quote that literally appears in the text you read. An abstract is not the paper; say which parts you did not read.
- A disputed or unconfirmed claim needs two independent original sources, one primary source you opened, and a counter-search you ran, before it is stated as fact.
- Ask Aster to keep a paper with `library add`; never download PDFs into the Library or edit its files yourself.
- Keep result numbers from Runs out of this skill: they go through `claim add` (see `aster-core`).

## Route

Open a reference as `references/<topic>.md` beside this file, or run `aster skills get aster-literature --reference <topic>`.

| Situation                                                                            | Read                                                     | When                                                   |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------ |
| Add a citation or BibTeX entry, audit `references.bib`, a key is missing or doubtful | [citation-workflow](references/citation-workflow.md)     | before you write or change any `.bib` entry or `\cite` |
| Explain or mine a supplied paper, PDF, arXiv link or excerpt                         | [reading-a-paper](references/reading-a-paper.md)         | before the first chunk of the explanation              |
| Find, list or rank papers; the closest prior methods; what to read                   | [related-work-search](references/related-work-search.md) | before the first query                                 |
| Keep notes on the papers as linked pages                                             | [research-wiki](references/research-wiki.md)             | before creating or editing `notes/wiki/`               |
| A claim is disputed, surprising or sources disagree                                  | [contested-claims](references/contested-claims.md)       | before you state it in text or a plan                  |

## Workflow

- [ ] Find the task in the Route table and read its reference.
- [ ] Look in the project first: `node H/cli.mjs writing bib` (citable keys), the Library (`.aster/library/`), and the `[in Library]` mark in search output.
- [ ] Search: `node H/cli.mjs papers search "<query>" [--max N] [--before YYYY-MM-DD]` (arXiv only; every word must match). For journals and proceedings use web tools against Crossref, DataCite, OpenAlex or the publisher page; the harness verifies no DOI itself.
- [ ] Confirm each paper in two sources and fetch its BibTeX by DOI or arXiv record.
- [ ] Read the papers that carry the answer, with quotes and a covered / next / missing ledger.
- [ ] Keep the ones that matter: `node H/cli.mjs library add --arxiv <id> --why "closest prior method for <claim>"`.
- [ ] Record what stays unconfirmed: `node H/cli.mjs state note --section assumptions --text "UNVERIFIED: <claim> - <basis>; check: <command>"` (each call replaces the section, so merge with what it holds).
- [ ] Hand off: the text is aster-writing, baselines and ablations are aster-experiment-design.

## Gotchas

- `papers search` is arXiv only and needs every word to match: use few, short queries and quoted phrases. Conference papers without an arXiv copy do not appear.
- `library add` asks the person (or adds at once if they chose automatic adding); it does not edit `paper/references.bib`. Add the verified entry to the bibliography separately, then the key shows in `writing bib`.
- A key that `writing bib` does not list fails `writing check` (WC-CITE-KEY). Do not cite a "likely" key.
- A source that was down is "uncertain" or "error", never "fake". Re-run the lookup later.
- Two URLs that trace to one paper are one source, not two independent ones.
- The wiki, if any, lives in `notes/wiki/`; `.aster/` is written through the harness only.

## Good / bad

- Bad: "Add `@article{vaswani2017attention, ...}` from memory."
- Good: search, find 1706.03762, confirm on arXiv and Crossref, fetch the entry, match title, first author and year, add it under `vaswani_2017_attention`, and check that `writing bib` lists it.
- Bad: "Paper X reports about 80% accuracy."
- Good: "Table 2, 'top-1 accuracy 79.8' (p. 6); source state: full text, appendix not read."

## Recovery

- A lookup fails or a source is unreachable: record `error` or `uncertain`, say which source, and retry later; keep `\cite{TODO:...}` meanwhile.
- A DOI resolves to a different paper: status `mismatch`; show the person both records and let them choose.
- Search finds nothing: fewer words, the method's name, or another corpus; report the gap instead of filling it.
- The paper text is empty or garbled: list those pages as missing and ask for another copy.

## Do not use when

- Writing or revising the related-work section, the introduction or any paper text: aster-writing.
- Planning baselines, ablations or compute for an experiment: aster-experiment-design.
- Answering reviewers, or drawing a figure: aster-rebuttal and aster-figures.
