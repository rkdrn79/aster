<!-- Adapted for Aster from rlaope/oh-my-hermes agent-skills/ulw-research (evidence records) @2ab733f (MIT, (c) 2026 oh-my-hermes contributors); rewritten for Aster. -->

# Contested claims

## Why

A claim repeated in five places often has one origin: a blog quotes a paper, a survey quotes the blog. Writing it into related work or a baseline as established fact spreads an error, and a reviewer who checks the original finds it. A short gate decides whether a claim may be stated plainly, stated with a hedge, or left out.

## Do

1. Name the claim in one sentence and who leans on it (the manuscript, a plan, a baseline choice). The gate applies to a claim that is disputed, surprising, or that you cannot confirm; a settled textbook fact does not need it.
2. Collect support as sources with an origin group (the lab or team that produced it) and a type: primary (the paper, dataset or code itself) or secondary (a survey, blog or news item).
3. A republication or quotation counts as its original, once. Two URLs that trace to one paper are one source. When the origin cannot be traced, write "origin unknown"; never present an unknown origin as independent.
4. The claim is corroborated only when all hold:
   - support from two independent original groups, on different publishers or domains;
   - at least one direct primary source that you opened;
   - one counter-search you actually ran, recorded as its query and outcome: results found, none found, or not run. A planned search is not an observed one, and "none found" from a real search counts.
5. Give the status: corroborated; unresolved (evidence thin or conflicting; it may lack evidence altogether); refuted (needs evidence that refutes it, and a counter-search that found it). A refuting source linked to the claim triggers the gate even if nobody flagged the claim as disputed.
6. State the claim in the text to match its status. Corroborated: plain, with the primary citation. Unresolved: hedged ("reported in [x]; we could not confirm it") or left out. Refuted: do not use it as support. An unresolved claim is never promoted into a premise or a baseline's reported number.
7. Search to saturation, not forever. Stop when two consecutive rounds bring no new evidence for the claim, or when the budget the person set is spent. If you stop on budget, report the result as partial and name what stays unresolved.
8. Record what stays open so a fresh session sees it, one line each: `node H/cli.mjs state note --section assumptions --text "UNVERIFIED: <claim> - <basis>; check: <command>"`, and the question itself with `--section open-questions`. Each call replaces the whole section, so read it first and send the merged text.

## Do not

- Count a syndicated or copied page as a second source.
- Treat a quotation you did not open as a primary source.
- Mark a counter-search "none found" when you did not run one.
- Use this gate for result numbers from the project's own Runs; those go through `claim add`, not literature.

## Checklist

- [ ] The claim, and who leans on it, written as one sentence.
- [ ] Each source has an origin group, a type, and a retrieved location (page, section or file).
- [ ] At least two independent originals and one opened primary source, or the status is not "corroborated".
- [ ] The counter-search has a query and an observed outcome.
- [ ] The wording in the text matches the status; open items are in `state note`.

## Recovery

- Only one original exists: status unresolved; cite it as that source's report, hedged.
- The sources contradict each other: present both readings with their citations; do not average them.
- A search source was down or rate-limited: record the counter-search as not run, and retry later; never write it up as "no results".
- The primary source is paywalled or missing: say that you read a secondary source only, and keep the claim unresolved.
