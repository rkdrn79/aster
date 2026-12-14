---
summary: Find the closest prior work with a bounded search, then read the few papers that carry the answer.
when: Asked to find, list or rank papers on a topic, the closest prior methods, or what to read before planning or writing.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+papers\s+search\b
  kinds:
    - search
    - prior-work
    - closest
  prompt:
    - find papers on
    - find related papers
    - closest prior work
    - closest prior method
    - what should i read on
    - literature search
    - search the literature
    - find the baselines
    - who else has done
    - prior work on
    - search arxiv
    - what has been published
    - survey of the field
    - has anyone already
    - has anyone tried
    - check before we plan
    - papers search
  ko:
    - 관련 논문 찾아
    - 관련 연구 찾아
    - 선행 연구 검색
    - 논문 검색
    - 가장 가까운 연구
    - 문헌 조사
    - 뭘 읽어야
    - 비슷한 연구
---

<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/omh-source-finder (literature-retrieval) @2ab733f (MIT, (c) 2026 oh-my-hermes contributors; it adapts practices of alphaXiv/OpenResearch, no upstream text); rewritten for Aster. -->

# Related-work search

## Why

Searches from memory miss the closest prior method, and reviewers' most common request is a comparison with it. Unbounded searches burn the budget by calling every corpus on every topic. A bounded search with a ranked list gives the person something to decide on, and gives the plan its baselines.

## Do

1. Pick the corpus by topic and query only the ones the topic needs: arXiv through `node H/cli.mjs papers search "<query>" [--max N] [--before YYYY-MM-DD]` for ML, CS, math and physics preprints (every word must match; quote a phrase); OpenAlex (`api.openalex.org/works?search=...`, no key) for journals, conferences and citation counts; PubMed for biomedical papers. Where the topic sits between fields, query two corpora in the same round.
2. Write queries only from the person's own words and words already seen in results. Never expand an acronym by guessing. When a query mixes ordinary words with acronyms, add one extra query of only the acronyms.
3. Fix one publication window and one ordering (relevance, recency or citations) for the whole request and keep them for every round.
4. Rate the request 1 to 10, then spend at most this many follow-up rounds: 1 to 3 none; 4 to 7 one; 8 to 10 one or two. A follow-up targets one named gap (a missing method, benchmark, venue or subtopic); a round that only rephrases an earlier query does not count as new. The table is a ceiling.
5. Stop when more than 80% of the results in a round are ones you already have.
6. Dedupe across corpora: exact id first, then DOI or arXiv id, then the normalised title. Keep the arXiv copy of a paper that also appears elsewhere, because it has full text. Do not compare arXiv-side popularity with OpenAlex citation counts as numbers; rank across corpora by topical fit.
7. Return 5 to 15 candidates, strongest first, each with one line on why it matters. Fewer strong papers beat padding. Every candidate comes from a result returned in this request, never from memory; if none survives, report the gap.
8. A listing is not a read. Abstract, method and claims stay unread until you open the paper; for the 3 to 5 that carry the answer, read them (see the paper-reading guidance) before you describe what they do.
9. For planning, record the closest 3 to 5 methods with the plan's `baselineSearch.closest` (method, title, arxiv or doi, year, why, claim). `plan submit` asks Aster to keep each in the Library; otherwise ask directly: `node H/cli.mjs library add --arxiv <id> --why "closest prior method for <claim>"`.
10. For a survey, write the inclusion criteria before screening, then screen the borderline papers a second time and list what was excluded and why.
11. Writing the related-work text from the list is aster-writing; choosing baselines and ablations is aster-experiment-design.

## Do not

- Add a paper because it sounds right; if it was not in a returned result it is not a candidate.
- Call every corpus by habit, or widen the window halfway through.
- Treat arXiv search as the whole literature: it has no journals and no proceedings-only papers.
- Describe a paper's method from its title or abstract alone.

## Checklist

- [ ] Corpus choice, window and ordering written down once.
- [ ] Difficulty rating and the follow-up rounds actually spent are stated.
- [ ] Results deduped; 5 to 15 candidates with a reason each, all from returned results.
- [ ] The closest 3 to 5 are recorded (plan or `library add --why`).
- [ ] The answer says which candidates were read and which were only listed.

## Recovery

- `papers search` returns nothing: use fewer words (the problem, the mechanism, a known method's name); it needs every word to match.
- Results saturate after round one: stop and report; a second round that finds no new ids is wasted.
- The topic is mostly journal literature: say that arXiv coverage is partial and query OpenAlex too.
- The person wants an exhaustive review: set the budget they declare (rounds or reads), count every attempt against it, and report what stays unsearched.
