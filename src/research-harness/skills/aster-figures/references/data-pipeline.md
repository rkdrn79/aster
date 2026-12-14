---
summary: 'Data-pipeline and dataset-construction figures: stages with rules and counts, funnel, data engine, final dataset.'
when: 'Drawing how a dataset was built or filtered: sources, processing stages, counts, thumbnails, a data engine loop.'
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+kit\s+(?:genres|pipeline|stage|funnel)\b
  prompt:
    - data pipeline figure
    - data pipeline diagram
    - dataset construction figure
    - dataset pipeline figure
    - data curation figure
    - filtering funnel
    - dedup stage
    - annotation pipeline figure
    - how the dataset was built figure
    - data collection figure
  ko:
    - 데이터 파이프라인 그림
    - 데이터셋 구축 그림
    - 데이터 수집 과정 그림
    - 데이터 필터링 깔때기
    - 데이터 엔진 그림
    - 어노테이션 파이프라인 그림
---

# Data pipelines and dataset construction

Read this when the figure shows how data is collected, filtered or annotated.

## Why

A data pipeline reads source, processing, final dataset, left to right, and its point is the shrinking: each stage carries its rule and its count. Pipelines and data-curation figures scored 8.0 to 8.25 in the benchmark, among the best kinds, because every stage said something concrete.

## Do

- _Data pipeline or dataset construction_ (`pipeline`, `funnel`): source → processing → final
  dataset, left to right, one stage per step with its rule as the note ("fastText en ≥ 0.65",
  "MinHash, 13-grams") and its count, so the shrinking shows ("5.8B → 2.1B → 140M"); stages
  carry no icons in the paper look (an icon such as `globe`, `filter`, `dedup` or `annotator`
  only in an illustrated teaser, or when the person asks).
  Show two or three real examples per stage: thumbnails, a text snippet, a duplicate crossed
  out at dedup. An annotator or a model in the loop is named on the stage it acts in. A data
  engine is one loop arrow from the dataset back to the stage it retrains. The final dataset is
  the hero, in the accent. Avoid a box per verb, missing counts, an icon legend, and more than
  six stages; fold minor steps into a note.

- `fig.pipeline({ id, x, y, w, h, stages: [{ title, note, count, thumbs, snippet, chips }], labels, numbered, final, loop: { from, to, label, role } })` draws the row; counts (`5.8e9`, `'2.1B'`) print at the bottom with a log-scale bar; `chips` list sub-steps as pills; the last stage is the dataset in the accent. `fig.stage` places one card, `fig.funnel({ stages: [{ label, count }] })` draws a funnel. Stage ids are `<id>-s<n>`.
- Labels on arrows are one word each; the rule belongs in the stage's note.
- Run `figures kit genres` for every option and default.

## Don't

- Draw a box per verb, leave counts out, add an icon legend, or draw more than six stages: fold minor steps into a note.
- Put icons on stages in the paper look; an icon such as `globe`, `filter` or `dedup` is only for an illustrated teaser or when the person asks.
- Name an annotator or a model in the loop anywhere but on the stage it acts in.

## Checklist

- [ ] Source, stages, final dataset left to right; the final dataset is the hero in the accent.
- [ ] Each stage has its rule as the note and its count, so the shrinking shows.
- [ ] Two or three real examples per stage (thumbnails, a text snippet, a duplicate crossed out at dedup).
- [ ] A data engine is one loop arrow from the dataset back to the stage it retrains.

## Recovery

- A stage title is too long and shrinks (kit warning): give that stage `w` or shorten the title.
- Cards far taller than their content: drop `h`, or add the thumbnails the stage needs.
- Counts unknown: say so in the reply and draw the stages without bars rather than invent numbers.
