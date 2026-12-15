# Third-Party Notices

This application is based on Orca by Lovecast Inc., used under the MIT License.
The upstream copyright notice and permission notice are reproduced below as the
license requires.

Bundled runtime components (Electron, Chromium, Node.js and npm packages) remain
under their own licenses. Electron's and Chromium's notices ship beside the app
executable (`LICENSE` and `LICENSES.chromium.html`), and each npm package carries
its license in its own folder.

## Paseo relay

`relay/` is based on the Cloudflare relay adapter in Paseo (`packages/relay`), copyright (c)
2025-present Mohamed Boudra, used under the Apache License, Version 2.0. The full license text is
in `relay/LICENSE`, and `relay/README.md` lists the changes.

## Figure kit assets

The Figure kit in `src/research-harness/vendor/` bundles:

- **MathJax 3.2.2** (`vendor/mathjax/`), copyright The MathJax Consortium, under the Apache
  License, Version 2.0 (full text in `vendor/mathjax/LICENSE`). Only the TeX input and SVG output
  are bundled, by `config/scripts/vendor-figure-mathjax.mjs`.
- **Noto Emoji** images (`vendor/icons/noto/`), copyright Google LLC, under the Apache License,
  Version 2.0 (full text in `vendor/icons/noto/LICENSE`), taken from googlefonts/noto-emoji at
  commit 41e31b1, the last whose images were released under that license.
- **Lucide** icons (`vendor/icons/lucide/`), copyright Lucide Contributors, ISC License, with
  portions copyright Cole Bemis (Feather, MIT License); both texts are in
  `vendor/icons/lucide/LICENSE`.
- **Photographs** from Wikimedia Commons (`vendor/photos/`), each dedicated to the public domain
  under CC0 1.0 by its author; titles, authors and source pages are in
  `vendor/photos/SOURCES.json`.
- **Microsoft Fluent Emoji** Flat images (`vendor/illustrations/fluent/`), copyright Microsoft
  Corporation, MIT License (full text in `vendor/illustrations/fluent/LICENSE`), taken from
  microsoft/fluentui-emoji at commit 1ffb34c and recoloured into the kit's colour roles by
  `config/scripts/vendor-figure-illustrations.mjs`.
- **IBM Carbon Design System** pictograms (`vendor/illustrations/carbon/`), copyright IBM Corp.,
  under the Apache License, Version 2.0 (full text in `vendor/illustrations/carbon/LICENSE`), taken
  from carbon-design-system/carbon at commit f615c75 (no IBM-brand pictograms) and recoloured to
  one ink. Each file's source, licence and tags are in `vendor/illustrations/SOURCES.json`.

## Figure paper fonts

The Figures page's paper look sets text in two LaTeX faces, bundled unmodified in
`src/renderer/src/assets/fonts/paper/` from TeX Live (version 2.004 of each):

- **Latin Modern Roman 10 Regular** (`lmroman10-regular.otf`), copyright 2003, 2009 B. Jackowski
  and J. M. Nowacki (on behalf of TeX users groups);
- **TeX Gyre Termes Regular** (`texgyretermes-regular.otf`), copyright 2006, 2009 for TeX Gyre
  extensions by B. Jackowski and J. M. Nowacki (on behalf of TeX users groups).

Both are released under the GUST Font License (full text in
`src/renderer/src/assets/fonts/paper/GUST-FONT-LICENSE.txt`). Exported figures carry the face
they use inside the SVG and PDF.

## Server figure renderer

The server package (orcad) draws figure previews while the desktop is closed
(`src/main/research/figure-host/`). Beside it ship, with their notices in
`figure-host/NOTICES.txt`:

- **resvg-wasm 2.6.2** (`figure-host/resvg.wasm`), unmodified, copyright the resvg and resvg-js
  authors, under the Mozilla Public License, Version 2.0 (https://mozilla.org/MPL/2.0/). Its
  source is at https://github.com/yisibl/resvg-js (tag v2.6.2).
- **Excalidraw** 0.18.1 (MIT) and **happy-dom** (MIT), bundled into `figure-host-worker.js`, which
  ends with their license comments and those of the packages they bring.
- The faces figure text is set in (`figure-host/fonts/`): Latin Modern Roman 10 and TeX Gyre
  Termes (GUST Font License, above); Nunito (copyright 2014 The Nunito Project Authors),
  Excalifont (copyright 2024 Excalidraw), Virgil (copyright 2011 Your Own Font Foundry) and
  Cascadia Code (copyright 2019 Microsoft Corporation, Reserved Font Name Cascadia Code), under
  the SIL Open Font License 1.1 (full text in `src/main/research/figure-host/fonts/OFL.txt`); and
  Liberation Sans 1.05 (digitized data copyright 2007 Ascender Corporation) as Excalidraw bundles
  it, under the GNU General Public License version 2 with the font exception. Nunito and
  Excalifont are Excalidraw's subset files merged into one TrueType file each (fontTools), glyphs,
  metrics and names unchanged.

## Hermes Agent

The model-refusal classes in `src/shared/model-refusal-classifier.ts` and the cooldown rules in
`src/shared/model-route-cooldown.ts` follow Hermes Agent (`agent/error_classifier.py`,
`agent/fallback_cooldown.py`), copyright (c) 2025 Nous Research, used under the MIT License. The
wording tables are rewritten for Claude Code and Codex output, and some test phrasings come from
Hermes's own tests. The agent hook runtime's repeat thresholds and steer wording
(`src/cli/agent-hooks/handlers/guardrail-text.ts`) follow `agent/tool_guardrails.py`, and its
unchanged-status nudge (`handlers/auto-watch.ts`) follows the idea of
`tools/process_registry_wait_policy.py`; the code is Aster's own. The rule of the evidence stages that an
exit counts only when the launcher captured it follows `agent/verification_stop.py` (the idea, not its
code). Project memory (`src/research-harness/research-memory-*.mjs`) takes its 14-day stale and 30-day
archive steps, and the exemption of pinned items, from Hermes's curator. The skill text listed under
"Skill text adapted from skill collections" below also draws on Hermes's research skills; nothing else
from Hermes is included.

```
MIT License

Copyright (c) 2025 Nous Research

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## oh-my-hermes

"Model by work" (`src/research-harness/research-model-chains.mjs`) takes the idea of routing by kind
of work, with a chain of models per kind, from oh-my-hermes (`src/coding/model_routing.py`),
copyright (c) rlaope, used under the MIT License. No code is copied; Aster walks the chain itself.
The evidence stages (`src/research-harness/research-evidence-stages.mjs`, shown as `Run · reported`)
follow its `src/evidence/labels.py`: two axes (a phase noun, never a gerund, and a stage), the `·`
separator, and unknown values failing closed to the lowest stage. Its test vectors
(`tests/test_evidence_labels_policy.py`) are adapted in `research-evidence-stages.test.mjs`. The rule
that an exit counts only when the launcher captured it itself comes from Hermes Agent's
`agent/verification_stop.py` (see "Hermes Agent" above).
Some skill text also adapts oh-my-hermes workflows; see "Skill text adapted from skill collections" below for
its notice.

## Skill text adapted from skill collections

The bundled `aster-writing`, `aster-literature` and `aster-rebuttal` skills rewrite guidance from the
projects below, each used under the MIT License. Each adapted reference carries a one-line source
comment with the upstream path and commit. Hermes Agent (copyright (c) 2025 Nous Research) is licensed
in its own section above; its `research-paper-writing`, `llm-wiki` and `grounded-citations` skills are
the source for the citation workflow, checklists, reviewer guidelines, research wiki and the
verbatim-quote rule. No venue template files, OAuth identifiers or Python code are included.

### oh-my-hermes contributors

oh-my-hermes (`agent-skills/omh-paper-learning`, `omh-source-finder/references/literature-retrieval.md`, `ulw-research/references/evidence-records.md`, commit 2ab733f): the reading ledger, literature search rounds and the contested-claim gate in `aster-literature`. Its literature-retrieval text adapts practices of alphaXiv/OpenResearch; no upstream text is reproduced.

Research graphs port oh-my-hermes `src/plugin_bundle/omh/dag_core.py` and `tests/test_dag_core.py`
(commit 71ce2a0), copyright (c) 2026 oh-my-hermes contributors, used under the MIT License, into
`src/research-harness/research-graph-dag-core.mjs` and its test: dependency checks, layers, critical
path, bottlenecks and glob-aware shared write scopes. From `dag_run.py` they take only the limit
constants, the prompt markers, the lint names and the `CRITERION <id> #<token>: <status>` line form
(`research-graph-schema.mjs`, `research-graph-verify.mjs`); its parent-model-driven loop is not
used, because Aster's host schedules the graph.

The skill reference router (`src/cli/agent-hooks/skill-routing/lexical.ts`) ports oh-my-hermes
`src/routing/lexical_shortlist.py`, copyright (c) 2026 oh-my-hermes contributors, used under the
MIT License: its BM25 constants, field weights, English stopwords and stemmer, the Hangul bigram
rule with its "줘" request ending and stopwords, the anchor document-frequency cap and the score
floor. The admission rule (two anchors, or one anchor at score 10) follows its shortlist use.

`aster gpu fit` (`src/research-harness/research-gpu-fit.mjs`) ports oh-my-hermes
`omh-inference-serving/toolkit/scripts/vram_kv_calc.py` (copyright (c) 2026 oh-my-hermes
contributors, MIT License, the notice below): its effective bytes per parameter by dtype, the KV-cache
size per token, the tensor-parallel divisibility check and the verdict thresholds. The training
memory model (gradients, optimizer states, activations, checkpointing) is Aster's own, using the
per-layer activation formula published by Korthikanti et al. (2022); no code is taken from it.

Project memory (`src/research-harness/research-memory-*.mjs`) takes from oh-my-hermes memory
governance and admission (`src/plugin_bundle/omh/memory_governance.py`, `memory_admission.py`) the
closed decision reason codes, the relative-time phrase pattern, the instruction-shaped cues and the
rule that a correction replaces a record into history; `research-memory-bm25.mjs` copies the BM25
terms above for the harness, which cannot import the TypeScript router.

```
MIT License

Copyright (c) 2026 oh-my-hermes contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Claude AI Research Skills Contributors

Orchestra-Research/AI-Research-SKILLs, the upstream of Hermes's `research-paper-writing` skill: the checklists, citation workflow, reviewer guidelines and section-drafting steps that `aster-writing`, `aster-literature` and `aster-rebuttal` rewrite.

```
MIT License

Copyright (c) 2025 Claude AI Research Skills Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Ericsson AB

EricssonResearch/academic-writing-review (`skills/double-blind`, commit 1082254c): the ranked anonymity criteria and the mechanical pre-pass behind `aster-writing`'s anonymity audit.

```
MIT License

Copyright (c) 2026 Ericsson AB

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### wanshuiyin

wanshuiyin/Auto-claude-code-research-in-sleep (`skills/skills-codex/rebuttal`, commit 676f77f0): the three safety gates, response modes and character budget behind `aster-rebuttal`.

```
MIT License

Copyright (c) 2026 wanshuiyin

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Jesse Vincent

obra/superpowers (commit 522986d): `skills/receiving-code-review` for verify-before-conceding and no performative agreement in `aster-rebuttal`; `skills/test-driven-development` and its `writing-good-tests` note for the red, green, refactor loop and test-writing rules in `aster-coding`.

```
MIT License

Copyright (c) 2025 Jesse Vincent

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Kalaris Labs

KalarisLabs/research-agent-skills (`skills/citation-verification`, `skills/arxiv-submission`, commit b9181460): the citation statuses in `aster-literature` and the arXiv packaging steps in `aster-writing`.

```
MIT License

Copyright (c) 2026 Kalaris Labs

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Orca

```
MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Skill text adapted from external skill collections

Several research skills in `src/research-harness/skills/` (`aster-core`, `aster-experiment-design`, `aster-runs`, `aster-analysis`, `aster-review`, `aster-debug`, `aster-coding`) contain text rewritten from open-source agent skills. Each adapted reference names its source, the pinned commit and the licence in a comment after its frontmatter; most of the text and all machine-learning-specific parts are Aster's own. Nothing is copied wholesale, and no code is included. The sources are:

- Hermes Agent (`NousResearch/hermes-agent` @5feb54a), MIT, copyright (c) 2025 Nous Research (the full text is under "Hermes Agent" above): the human-evaluation, experiment-patterns, reviewer-guidelines, `systematic-debugging` and `spike` documents; and, for the two-agent conflict part of `aster-coding`, the `agent-merge-conflict-arbiter` skill (`optional-skills/autonomous-ai-agents`, @7bd5e4f).
- oh-my-hermes (`rlaope/oh-my-hermes` @2ab733f), MIT: `omh-data-analysis`, `omh-adversarial-consensus`, `omh-repro-audit`, `omh-verification-gate`, `omh-app-debugging`, `ulw-perf` and `ulw-loop/references/experiment-tree.md`; `aster-coding` rewrites `omh-verification-gate`, `omh-code-review`, `omh-git-workflow`, `ulw-perf`, `omh-codebase-onboarding`, `omh-ai-slop-cleaner` and `omh-agent-instructions` with their reference notes. Some of these in turn adapt `obra/superpowers`, `gsd-build/get-shit-done` and `mattpocock/skills` (MIT), whose notices follow.
- fcakyon/labrat @d83dd28b: `debug`, `reproduce`, `paper-check`, `compare`, `launch`.
- ARIS (`wanshuiyin/Auto-claude-code-research-in-sleep` @676f77f0): `experiment-audit`, `experiment-integrity`, `kill-argument`, `result-to-claim`, `ablation-planner`.
- EricssonResearch/academic-writing-review @1082254c: `experimental-rigor`, whose criteria adapt Alexander Jung's thesis guide.
- K-Dense-AI/claude-scientific-skills @06ce43d0: `statistical-analysis`, `statistical-power`.
- NVIDIA Megatron-LM skills @4287861d (`mcore-determinism-debug`, `mcore-run-on-slurm`), Apache License 2.0, copyright NVIDIA CORPORATION; authors named in each skill's frontmatter. The text was modified for Aster: Megatron-specific parts were removed and PyTorch and SLURM material added. The repository has no NOTICE file. The Apache License, Version 2.0 is reproduced in `relay/LICENSE`.
- yale-som-hpc/claude-code-marketplace @0a8f62da: the SLURM troubleshooting facts behind `slurm-triage`. The source is in the public domain (Unlicense); the text was rewritten from the facts and is credited here.

The Hermes Agent licence adds a notice that forks must not reuse Nous Research's OAuth client IDs; no such identifier is included. No venue style or bibliography files are included.

### oh-my-hermes (`rlaope/oh-my-hermes`)

MIT, copyright (c) 2026 oh-my-hermes contributors: the same copyright holder and licence text as "oh-my-hermes contributors" above, which is the one full copy.

### obra/superpowers

MIT, copyright (c) 2025 Jesse Vincent: the same copyright holder and licence text as "Jesse Vincent" above, which is the one full copy.

### gsd-build/get-shit-done

```
MIT License

Copyright (c) 2025 Lex Christopherson

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### mattpocock/skills

```
MIT License

Copyright (c) 2026 Matt Pocock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### fcakyon/labrat

```
MIT License

Copyright (c) 2026 Fatih Cagatay Akyon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Auto-claude-code-research-in-sleep (ARIS, `wanshuiyin`)

MIT, copyright (c) 2026 wanshuiyin: the same copyright holder and licence text as "wanshuiyin" above, which is the one full copy.

### EricssonResearch/academic-writing-review

MIT, copyright (c) 2026 Ericsson AB: the same copyright holder and licence text as "Ericsson AB" above, which is the one full copy.

### alexjungaalto/masterthesis (Machine Learning Theses Writing Guide)

```
MIT License

Copyright (c) 2023 Alexander Jung

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### K-Dense-AI/claude-scientific-skills

```
MIT License

Copyright (c) 2025 K-Dense Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
