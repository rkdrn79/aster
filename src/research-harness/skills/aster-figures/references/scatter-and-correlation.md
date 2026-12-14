---
summary: 'Scatter, correlation and trade-off figures and embeddings: styling, annotation, statistics stated honestly.'
when: Plotting one quantity against another, a correlation, a Pareto trade-off, or a 2D embedding of high-dimensional data.
triggers:
  commands:
    - (?:cli\.mjs|aster research)\s+figures\s+plot\s+(?:new\b[^\n]*--kind\s+(?:embedding|distributions|density)\b|kit\s+(?:embedding|project|parallel|joint|cloud)\b)
  kinds:
    - embedding
    - density
    - distributions
  prompt:
    - scatter plot
    - scatterplot
    - correlation plot
    - correlation figure
    - regression line plot
    - trade-off plot
    - pareto front plot
    - accuracy vs cost plot
    - t-sne plot
    - umap plot
    - embedding plot
    - pca plot
  ko:
    - 산점도
    - 상관 그래프
    - 상관관계 그림
    - 파레토 그래프
    - 트레이드오프 그래프
    - 임베딩 시각화
    - 티스니 그림
    - 유맵 그림
---

# Scatter plots, correlation and embeddings

Read this when one quantity is plotted against another, or high-dimensional data is shown in two dimensions.

## Why

aster_plot has no scatter helper: a scatter is plain matplotlib on the `ax` of `ap.figure` or `ap.panels`, so style, size and checks come from the layer and the claim comes from you. What a reader trusts is the statistic stated, the outliers named and the axes honest.

## Do

1. `figures plot new --name "<name>" --kind blank` for a plain scatter, or `--kind embedding` for projections by class and by time, then draw on `ax`: `ax.scatter(x, y, s=…, color=ap.color("ours"), alpha=…)`; colours by role from `ap.color`, `ap.series`, `ap.ramp`.
2. Embeddings: `ap.embedding(ax, X, labels=…, values=…, names=…, ours=…, axis_names=True)` (PCA here, or your t-SNE or UMAP coordinates; axes named "PC1 (41%)"); `ap.project(X, dims=2)` returns coordinates and explained variance; `ap.parallel` draws parallel coordinates, `ap.cloud` a 3D cloud.
3. Marginals: `ap.joint` in a `joint` cell (`kinds={"a": "joint"}`) shows densities or scatter with 1D densities on top and right; `ap.density` draws 2D contours.
4. Correlation: compute it (`numpy.corrcoef`, or `scipy.stats.pearsonr` and `spearmanr` when scipy is present), print the coefficient, its type and n in the panel with `ap.note(ax, "r = 0.82, n = 24", xy)` or in the caption; draw a fit line only when the claim is that fit.
5. Trade-offs: mark ours in the accent and the Pareto front with one thin line; label the few points that matter with `ap.note`, never a legend of twenty entries; log axes for cost.
6. Axes carry names and units, equal aspect where distance means something (an embedding).

## Don't

- Claim a correlation the figure does not state: give the coefficient, the type and n.
- Over-plot thousands of points as opaque dots: lower alpha, smaller markers, or contours.
- Colour by a continuous value with the accent ramp: use a perceptual map (`ap.cmap("seq")`, viridis).
- Show t-SNE distances as quantities: say the projection is for structure only.

## Checklist

- [ ] Statistic, type and n stated; outliers named or explained.
- [ ] Ours in the accent; at most four hues; colour bar compact and labelled.
- [ ] Axis names with units; log scale named in the label.
- [ ] `figures plot check` clean (`too-many-hues`, `missing-unit`, `missing-label`, `legend-covers-data`).

## Recovery

- Points hide a label: nudge the note with `xytext=(dx, dy)`; fewer labels.
- Classes overlap: draw ours last, `alpha` 0.6 to 0.8, or small multiples with `ap.panels`.
- An embedding looks empty: make the axes equal and fit the limits to the data.
