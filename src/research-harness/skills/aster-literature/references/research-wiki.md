---
summary: Keep an optional notes/wiki/ of linked pages that compile what the project's papers say; ingest, query, lint.
when: The person wants a persistent reading wiki or notes on the project's papers, or asks to ingest, query or lint it.
triggers:
  paths: ['**/notes/wiki/**', '**/wiki/index.md', '**/wiki/log.md', '**/wiki/SCHEMA.md']
  kinds: [wiki, notes]
  prompt:
    [
      research wiki,
      reading notes,
      literature notes,
      knowledge base,
      ingest this paper into the wiki,
      add to the wiki,
      lint the wiki,
      wiki page,
      compile my notes,
      notes on the papers,
      paper notes,
      notes wiki,
      wiki for the papers,
      notes that link,
      orphan pages,
      wiki
    ]
  ko: [위키, 읽기 노트, 논문 노트, 지식 베이스, 노트 정리, 위키에 추가, 문헌 노트]
---

<!-- Adapted for Aster from NousResearch/hermes-agent optional-skills/research/llm-wiki @5feb54a (MIT, (c) 2025 Nous Research; the pattern is Andrej Karpathy's LLM Wiki idea); trimmed and rewritten for Aster. -->

# Research wiki

## Why

Reading notes rediscovered from scratch on every question go stale, contradict each other and lose their sources. A small wiki compiles what was read once, links it, flags where papers disagree, and keeps every claim traceable. It is optional: the Library is the paper store, and a project that does not need notes should not get a wiki.

## Do

1. Division of labour: the person curates sources and directs the analysis; the agent summarises, cross-links, files and keeps the pages consistent.
2. Keep the wiki outside `.aster/`. That folder is written through the harness only. Use `notes/wiki/` in the project root:
   - `SCHEMA.md`: domain, naming rules, tag list, page types.
   - `index.md`: one line per page, grouped by section.
   - `log.md`: append-only list of actions with dates.
   - pages in `entities/` (methods, datasets, models), `concepts/`, `comparisons/` and `queries/` (answers worth keeping).
3. Raw sources are immutable. They are the Library PDFs and the project's own result files; pages link to them by Library id or arXiv id and never edit them. Record a sha256 for each ingested source so a changed file shows up.
4. Orient every session before touching anything: read `SCHEMA.md`, `index.md` and the last 20 to 30 lines of `log.md`. In a large wiki, also search for the topic before creating a page.
5. Ingest one source at a time:
   - look for an existing page on each entity or concept first, and update it instead of adding a near-duplicate;
   - give every page YAML frontmatter (`title`, `created`, `updated`, `type`, `tags`, `sources`) and at least 2 outbound links;
   - a page needs two or more sources, or carries `single-source` in its tags;
   - set `confidence` (high, medium, low) or `contested` when sources disagree, and say which source says what;
   - mark paragraphs that draw on one specific source with its id, so a reader can trace each claim;
   - add the page to `index.md` and a line to `log.md`.
6. Query through `index.md` first, then open the pages it names; file an answer worth keeping under `queries/`.
7. Lint on request: orphan pages (no inbound link), broken links, pages not updated since their sources changed, contradictions between pages, pages missing from the index. Report; fix only what the person approves.
8. One file per concept, lower-case hyphenated names, no spaces.
9. Results from Runs do not belong here as facts: they live in `.aster/` records and `claim`s. A wiki page may point at a Run, never restate its numbers.

## Do not

- Edit a raw source, or copy long passages from a paper; keep short quoted spans with an anchor.
- Create a page for something mentioned once; mention it in an existing page.
- Write to `.aster/` by hand, or sync the wiki to other tools unless the person asks.
- Resolve a contradiction silently: mark the page `contested` and list both sources.

## Checklist

- [ ] `SCHEMA.md`, `index.md` and `log.md` read before the first edit.
- [ ] Existing pages searched before a new page was made.
- [ ] Every new page has frontmatter, sources, 2+ links, an index line and a log line.
- [ ] Disagreements are marked `contested` with both sources named.
- [ ] A lint report lists orphans, broken links, stale pages and contradictions.

## Recovery

- No wiki exists yet: ask what the wiki covers, write `SCHEMA.md`, `index.md` and `log.md`, then confirm and suggest the first sources; do not ingest anything before that.
- `index.md` and the pages disagree: rebuild the index from the page frontmatter and log the repair.
- A source file changed (hash differs): re-read it, update the pages that cite it, and log the change.
- The wiki grows past what the index can hold: split the index by section, keeping one line per page.
