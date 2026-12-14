---
summary: Run the pre-submission gates and the venue checklist items before a paper is uploaded for review.
when: The person says the paper is about to be submitted, asks for a pre-submission or venue checklist, or asks about page limits.
triggers:
  commands: ['\bverify\b.*--paper', '\bclaim\s+scan\b']
  paths: ['**/checklist*.tex', '**/paper_checklist*', '**/*checklist*.tex']
  kinds: [submission, checklist]
  prompt:
    [
      submission checklist,
      pre-submission,
      before submitting,
      ready to submit,
      submit the paper,
      paper checklist,
      neurips checklist,
      icml checklist,
      iclr checklist,
      acl checklist,
      page limit,
      desk reject,
      llm disclosure,
      reproducibility checklist,
      broader impact,
      ethics statement,
      pages is the main text,
      main text allowed,
      disclose that an llm,
      verify before uploading
    ]
  ko:
    [
      제출 전 점검,
      제출 체크리스트,
      제출 준비,
      학회 체크리스트,
      페이지 제한,
      데스크 리젝,
      재현성 체크리스트,
      윤리 선언,
      체크리스트 항목,
      빠진 게 없는지
    ]
---

<!-- Adapted for Aster from NousResearch/hermes-agent research-paper-writing checklists and its submission phase @5feb54a (MIT, (c) 2025 Nous Research; itself adapted from Orchestra-Research/AI-Research-SKILLs, MIT, (c) 2025 Claude AI Research Skills Contributors); rewritten for Aster. -->

# Submission checklist

## Why

A missing checklist, a template change or a leaked name ends a submission before anyone reads it. `writing check` covers prose and structure; it does not know page limits, venue checklists or identity leaks, so those are checked here.

## Do

1. **Pin the venue and year**, then read that year's call for papers. Venue rules change each cycle; write the limit, required sections and the URL you read in your report. The values below are from recent cycles and are a starting point to verify.
2. **Run the harness gates** and read each verdict:
   - `node H/cli.mjs verify --paper --json`: read `verdict`; `checks_clear` means the automated checks found nothing open, not that the science is right.
   - `node H/cli.mjs claim audit` (exit 1 on `mismatch` or `missing-evidence`) and `node H/cli.mjs claim scan` (result numbers no claim backs).
   - `node H/cli.mjs writing check --file <main.tex>` on the whole manuscript: fix every error; each warning you keep gets a reason.
3. **Content**: every abstract and introduction claim is paid off in the experiments; error bars or intervals with the number of seeds and how they were computed; baselines current and fair; hyperparameters, splits and how they were selected; compute (GPU type, hours per run, total); a limitations section; all floats captioned and referenced.
4. **Venue items** (verify each against the current call):
   - NeurIPS: a paper checklist after the references (claims, limitations, theory and proofs, reproducibility, data and code access, experimental details, statistical significance, compute, ethics code, broader impacts, safeguards, licences, asset documentation, human subjects, IRB, LLM declaration); a missing checklist is a desk reject.
   - ICML: a broader-impact statement at the end, outside the page limit; reproducibility and statistics items.
   - ICLR: a separate appendix section describing an LLM's role when it contributed to ideation or substantial writing. Aster's Writing agent writes text, so tell the person and let them decide what to disclose.
   - ACL: a Limitations section (outside the page limit) and the responsible-NLP items.
   - AAAI: the style file unmodified; any spacing or font tweak can be rejected. COLM: frame the contribution for language-model work.
   - Typical main-text limits in recent cycles: 7 to 9 pages; references and appendix unlimited. Count pages from the compiled PDF.
5. **Format**: the official template for this year, no margin or font changes; vector figures; `booktabs` tables; no `?` in citations; no overfull boxes in running text; required sections present; page numbers as the template sets them for review.
6. **Anonymity**: run the full audit if the venue is double-blind (see the aster-writing Route table).
7. **Reproducibility**: code and data availability stated (an anonymous link for review); environment and the exact commands for each main table; seeds; no absolute paths or credentials in the released files.
8. **Compile from clean** and open the PDF: all figures render, all citations resolve, the page count fits.
9. **Hand off with a `Not checked:` list** (for example: supplementary files not opened, venue checklist not filled, links not opened). Put open items in `node H/cli.mjs state note --section open-questions --text ...`.

## Do not

- Report "ready" from `checks_clear` alone, or from a clean compile alone.
- Fill a checklist answer the person has not decided (ethics, IRB, LLM use, release plans); list the question.
- Modify the template to fit the page limit; cut content or move it to the appendix instead (never the only copy of critical evidence).
- Cite venue rules from memory; they change every cycle.

## Checklist

- [ ] Venue, year and the URL of the rules read are named in the report.
- [ ] `verify --paper`, `claim audit`, `claim scan` and `writing check` ran and their results are summarized.
- [ ] Page count measured on the compiled PDF against the limit.
- [ ] Every required venue checklist or statement exists, with undecided answers listed for the person.
- [ ] The anonymity audit ran (double-blind) or the venue was confirmed as not blind.
- [ ] A `Not checked:` list ends the report.

## Recovery

- Over the page limit: cut restating sentences and announcements first, then move proofs, per-dataset tables and implementation detail to the appendix, then combine tables; keep the argument in the main text.
- `verify --paper` is `blocked`: read the finding IDs, fix what your changes caused, and list the rest for the person; do not accept or dismiss findings yourself.
- The checklist asks something the project cannot answer (compute, licences): write the question into `state note` and ask the person.
