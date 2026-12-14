---
summary: Add or audit citations without inventing BibTeX; verify by DOI or arXiv and match title, first author and year.
when: Adding a citation or BibTeX entry, auditing paper/references.bib, or a cite key is missing or doubtful.
triggers:
  commands:
    [
      '(?:cli\.mjs|aster research)\s+writing\s+bib\b',
      'doi\.org|api\.crossref\.org|api\.openalex\.org|api\.datacite\.org'
    ]
  paths: ['**/references.bib', '**/*.bib', '**/refs.bib', '**/library.bib']
  kinds: [citation, bibtex, bib]
  prompt:
    [
      bibtex,
      add a citation,
      add this citation,
      cite key,
      citation key,
      references.bib,
      is this reference real,
      verify the reference,
      verify the citations,
      hallucinated citation,
      fake citation,
      doi lookup,
      missing citation,
      check the bibliography,
      check each doi,
      wc-cite-key,
      wc-bib-missing,
      doi in my .bib
    ]
  ko: [인용 추가, 참고문헌, 레퍼런스 확인, 인용 검증, 가짜 인용, 비브텍스, bibtex 만들어, 인용 키]
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/research-paper-writing (citation workflow) @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors) and KalarisLabs/research-agent-skills skills/citation-verification @b9181460 (MIT, (c) 2026 Kalaris Labs); rewritten for Aster. -->

# Citation workflow

## Why

Models write references that look right and are not: real author names on a title nobody published, a real DOI attached to another paper, a wrong year. Published studies put the error rate of model-written citations near 40%, and a nonexistent reference can mean desk rejection or a correction. In the writing bench, 8 of 24 naive drafts invented citation keys or credited the person's method to a published paper.

## Do

1. Treat the `.bib` as the only source of keys. `node H/cli.mjs writing bib` lists every key the manuscript may cite, with titles. A paper that is not there is added through the steps below, never typed from memory.
2. Search. Aster's `node H/cli.mjs papers search "<query>"` covers arXiv only; for journals and conference proceedings use web tools against Crossref, DataCite, OpenAlex or the publisher page. The harness verifies no DOI itself, so verification is a lookup you run and report.
3. Confirm the paper in two sources (for example arXiv plus Crossref, or OpenAlex plus the publisher page).
4. Fetch the entry, never compose it: `curl -LH "Accept: application/x-bibtex" https://doi.org/<doi>`, or the arXiv record for a preprint.
5. Match the record: a resolving DOI proves nothing until title, first author and year all agree with the entry. Lookup order is Crossref, DataCite (datasets, software), OpenAlex, arXiv.
6. Check that the cited paper supports the sentence: read the abstract or the cited section. If it does not, change the sentence or the source.
7. Prefer the peer-reviewed version over its preprint unless the venue asks otherwise; conference papers without a DOI keep the proceedings URL and may keep `eprint`.
8. Use a consistent key `author_year_firstword` (`vaswani_2017_attention`) and the right type (`@inproceedings` for proceedings, `@article` for journals, `@misc` with `eprint` and `archiveprefix = {arXiv}` for preprints). Conference templates ship natbib with BibTeX, so write natbib entries.
9. Put the entry in the project bibliography (`paper/references.bib`). The key then appears in `writing bib` and can be cited. When a paper matters to the project, also ask `node H/cli.mjs library add --arxiv <id> --why "<why>"`; the person decides what goes into the Library.
10. When a source cannot be confirmed, write `\cite{TODO:what-it-must-show}` in the text and `% UNVERIFIED` above the `.bib` entry, and say so in the hand-off.

## Statuses for an audit

When checking a whole `.bib`, give each entry one status and a fix:

- `verified`: identifier resolves; title, first author and year agree.
- `found-add-doi`: no DOI in the entry but an unambiguous match exists; add the `doi` field (the only fix to apply without asking).
- `mismatch`: the DOI resolves to a different work, or year or author disagree. Fix from the record or find the paper the person meant.
- `doi-not-found`: typo or fabricated; search by title.
- `uncertain`: title matches but year or author do not, or only a weak title match; check by hand (reprints, errata, homonyms).
- `not-found`: no plausible record anywhere; treat as fabricated until shown otherwise (theses, reports and grey literature may be absent from indexes).
- `retracted`: never cite as support; replace it or cite it explicitly as retracted.
- `unverifiable`: no DOI and no title; complete the entry first.
- `error`: the lookup failed (network, rate limit); re-run later. A source that was down is `uncertain` or `error`, never "fake".

Anything `mismatch`, `uncertain` or `not-found` goes to the person: only they know which paper they meant. Report as a table of key, status, problem and fix.

## Do not

- Write BibTeX from memory, generate an entry from "likely" metadata, or fill a missing field by guessing.
- Quietly keep an entry you could not verify.
- Hit an API in a loop: add a delay of 1 to 3 seconds, send a polite `mailto` to Crossref, and cache what you fetched.
- Download PDFs or edit the Library's files yourself.

## Checklist

- [ ] Every new entry came from a DOI record, an arXiv record or a publisher page.
- [ ] Title, first author and year match the entry; the claim it supports appears in the paper.
- [ ] The key follows `author_year_firstword` and shows up in `writing bib`.
- [ ] Unverified entries are marked `% UNVERIFIED` and listed in the hand-off.
- [ ] An audit ends in a table of key, status and fix, with mismatches left to the person.

## Recovery

- Search returns nothing: try fewer words, the method name, or the author plus year; use quotation marks for exact phrases.
- DOI gives no BibTeX: try the arXiv ID, or the publisher page; build the entry from that record's fields and say where each came from.
- Encoding problems: escape accents (`{\"u}`) or keep the file UTF-8; with biblatex use Biber only if the template allows it.
- `writing check` flags WC-CITE-KEY or WC-BIB-MISSING: the key is not in the bibliography; add the verified entry or change to a `TODO:` cite.
