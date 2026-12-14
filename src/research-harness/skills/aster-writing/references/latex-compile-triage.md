---
summary: Read a failed LaTeX or BibTeX build, find the first real error, and fix it without deleting content.
when: A build fails, a PDF shows "?" citations or references, a log has overfull boxes, or the Writing page reports a compile error.
triggers:
  commands: ['(?:^|\s)(?:tectonic|latexmk|pdflatex|xelatex|lualatex|bibtex|biber)\b']
  paths: ['**/*.blg', '**/*.bbl', '**/.aster/latex-build/**', '**/main.log']
  kinds: [compile, build]
  prompt:
    [
      latex error,
      compile error,
      build error,
      undefined control sequence,
      missing $ inserted,
      undefined citation,
      undefined reference,
      overfull hbox,
      tectonic,
      bibtex error,
      biber,
      pdf will not build,
      build log,
      missing package,
      file not found sty,
      '[?]',
      latex-build,
      latex build failed
    ]
  ko:
    [
      컴파일 에러,
      컴파일 오류,
      빌드 에러,
      빌드 실패,
      라텍스 오류,
      인용이 물음표,
      참고문헌 오류,
      패키지 없음,
      pdf 빌드,
      로그 좀
    ]
---

# LaTeX compile triage

## Why

A build prints dozens of lines, and most of them are consequences of the first error. Agents that patch the last line they see, or delete the figure or paragraph that "caused" it, leave the paper shorter and still broken. Aster compiles with Tectonic, so the messages and limits differ from a classic `pdflatex` log.

## How Aster builds

- The Writing page runs `tectonic --untrusted --synctex --chatter default --color never --outdir <staging> <main.tex>` from the manuscript's folder. Output goes to `.aster/latex-build/`, a cache you rebuild and never edit.
- `--untrusted` turns off shell escape: `minted`, `pythontex` and `\write18` fail by design. The first build on a machine downloads TeX packages (minutes; the build stops after 120 seconds with no output, 15 minutes in all); an offline first build fails to fetch them. A PDF over 24 MiB is built but not previewed.
- Tectonic runs BibTeX itself and has no Biber. Use natbib with BibTeX, or `biblatex` with `backend=bibtex`.
- With `tectonic` on PATH, rerun the same command to get the log; otherwise ask the person to press Compile on the Writing page and paste the build log.

## Do

1. **Find the first error, not the last.** Tectonic: the first line starting `error:` (file and line follow). `pdflatex` log: the first line starting `!`, then the `l.<n>` line under it. Warnings such as overfull boxes wait until the build succeeds.
2. **Classify it** with the list of messages below, fix only that, rebuild. Cascades disappear after the first fix; repeat until the build is clean.
3. **Read the nearest context**: the file and line, then the `\begin` or brace that should match. A reported line is where TeX noticed, which can be a paragraph after the cause.
4. **Keep the content.** Fix syntax, packages and paths. When an object cannot compile (a table, a figure), mark it `\todo{...}` in place and tell the person; never comment out or delete text to get a green build.
5. After a clean build, scan the log for `undefined`, `multiply defined`, `Overfull \hbox` in running text and `Float(s) lost`. Then `node H/cli.mjs writing check --file <tex>` reports unresolved `\ref` (WF-REF-UNDEFINED) and cite keys missing from the bibliography (WC-CITE-KEY).

Common messages:

- Undefined control sequence. Cause: typo, macro defined in a file not loaded, package missing. Fix: check the spelling; add `\usepackage` or `\input` the file that defines it.
- Missing $ inserted. Cause: `_`, `^`, `&`, `%`, `#` or `\alpha` in text. Fix: escape (`\_`, `\&`, `\%`, `\#`) or put it in math.
- File ended while scanning / Runaway argument. Cause: unbalanced `{}` or `\begin`/`\end`. Fix: count braces in the paragraph above the reported line; match each environment.
- Misplaced alignment tab / Extra alignment tab. Cause: table row has more `&` than columns. Fix: fix the column spec or the row; escape a literal `&`.
- File `x.sty` not found. Cause: package not in the bundle, offline, or a venue style missing. Fix: go online once; for a venue file ask the person for the official one and never substitute.
- Package option clash / Command already defined. Cause: two packages or two `\newcommand`s. Fix: load once with the options merged; rename the macro.
- `\includegraphics` file not found. Cause: wrong path, case or extension (paths are case-sensitive on Linux). Fix: fix the path; list the folder.
- Citation undefined, `[?]`. Cause: key not in the .bib, .bib not found, BibTeX failed, or one pass only. Fix: check the key with `writing bib`; read the BibTeX message; rebuild.
- BibTeX: `I couldn't open database file`, `I found no \citation commands`. Cause: wrong `\bibliography` name, or no `\cite` ran. Fix: fix the name (no `.bib` extension), run the build again.
- BibTeX: `Repeated entry`, `empty author`, `Illegal, another \bibstyle`. Cause: duplicate key, bad entry, two style commands. Fix: remove the duplicate; complete the entry; keep one `\bibliographystyle`.
- Too many unprocessed floats / Float(s) lost. Cause: floats pile up, or one sits in a box. Fix: add `\clearpage`, move floats earlier, shrink them.
- Dimension too large. Cause: pgfplots or TikZ range. Fix: restrict the axis range or sample fewer points.
- Overfull `\hbox`. Cause: long URL, table, unbreakable word. Fix: `\url{}`, reword, resize the table; ignore under 1pt.
- Label multiply defined. Cause: two `\label`s with one name. Fix: rename one; update its `\ref`s.

## Do not

- Edit a venue's `.sty`, class or margins to clear an error: some venues desk-reject modified templates.
- Add `-shell-escape` flags or swap engines to hide an error; say which package needs it and ask.
- Fix overfull boxes with `\sloppy`, negative `\vspace` or font-size changes.
- Reinstall or delete the build cache as a first step.

## Checklist

- [ ] The first error line was found and quoted before any edit.
- [ ] One fix per rebuild; the build output after the fix was read.
- [ ] No text, figure or table was deleted or commented out to pass.
- [ ] The final build is clean: no `?` citations, no undefined references, no overfull box in running text.
- [ ] `writing check` shows no new WC-CITE-KEY or WF-REF-UNDEFINED error.

## Recovery

- Build hangs or stops after 120 seconds: the first build is downloading packages; wait and rerun, or build with a local `latexmk -pdf` if `tectonic` cannot reach the network.
- The error moves each time you fix it: you are chasing a cascade; return to the first error line of the new output.
- A `.sty` is missing and cannot be fetched: stop, name the package and the template, and ask the person.
- The same message persists after three fixes: bisect by `\input`-ing sections out one at a time in a copy, then report the smallest failing piece.
