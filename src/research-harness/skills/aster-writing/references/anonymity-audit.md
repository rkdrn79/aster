---
summary: Audit a manuscript and its supplement for author-identifying leaks before a double-blind submission.
when: Preparing a blind submission, after adding a code link, acknowledgements or self-citations, or before uploading supplementary files.
triggers:
  commands:
    - \b(?:pdfinfo|exiftool|pdftotext)\b
  paths:
    - '**/anonymous*'
    - '**/acknowledg*.tex'
    - '**/supplement*'
  kinds:
    - anonymity
    - double-blind
  prompt:
    - double blind
    - double-blind
    - anonymous submission
    - anonymize
    - anonymity check
    - deanonymize
    - de-anonymize
    - author names in the pdf
    - self-citation phrasing
    - pdf metadata
    - anonymous github
    - desk reject anonymity
    - lab names
    - self-citations
    - who wrote the paper
    - leak into the source
    - pdfinfo
  ko:
    - 익명
    - 익명화
    - 더블블라인드
    - 저자 정보
    - 저자명 제거
    - 블라인드 제출
    - 자기 인용
    - 저자명
---

<!-- Adapted for Aster from EricssonResearch/academic-writing-review skills/double-blind @1082254c (MIT, (c) 2026 Ericsson AB) and NousResearch/hermes-agent research-paper-writing @5feb54a (MIT, (c) 2025 Nous Research); rewritten for Aster. -->

# Anonymity audit

## Why

Program chairs desk-reject anonymity breaches without appeal, and reviewers read footnotes, click links and open file properties. Aster's `writing check` lints prose and structure; it does not look for identity leaks, so this audit is a separate pass.

## Do

1. **Ask for the identifying strings first**: author names, affiliations, lab and group names, usernames, grant names, institutional dataset names. These are the highest-value input, since only the person knows them. Save them to a local file outside the paper folder (for example `/tmp/names.txt`, one per line).
2. **Scan the source, comments included** (a commented-out `% \author{...}` still ships):
   ```bash
   rg -n -i -F -f /tmp/names.txt paper/
   rg -n -i '\\(author|thanks|affiliation|email|orcid)\b|acknowledg|grant (no|number)|funded by|supported by' paper/
   rg -n -i 'our (previous|earlier|prior) (work|paper|method)|we (previously|have previously) (show|propos)|as we showed in|our (group|line of work)' paper/
   rg -n -i 'github\.com/|gitlab\.com/|huggingface\.co/[A-Za-z0-9_-]+|/Users/|/home/' paper/
   ```
3. **Inspect the artifacts text cannot show**: `pdfinfo main.pdf` and `exiftool main.pdf` for `/Author`, `/Creator`, `/Title`; `pdftotext main.pdf - | rg -i -f /tmp/names.txt`; figures and screenshots (usernames, logos, tool licences, file paths); the supplement (licence headers, code comments, `/home/<user>/` paths, git history); the PDF file name.
4. **Rank each finding** and quote the offending text, what it reveals and how a reviewer would use it:
   - Critical, desk-reject: names or affiliations in the PDF; "in our previous work [12]" instead of "Smith et al. [12] showed"; an acknowledgements section; a personal repository URL; author metadata in the PDF.
   - Major: a grant ID or fellowship that maps to one lab; a named system or dataset that works as a signature; a cluster of self-citations phrased as continuity; thanks or funding moved into a footnote; a link to a non-anonymous preprint of this paper.
   - Significant: a page limit overrun; a supplement that names the authors; an institution-specific dataset description; a camera-ready format in a blind submission.
   - Moderate and minor: named thanks to colleagues, internal codenames or `TODO(author)` comments, talk or blog links, inconsistent "Anonymous" placeholders, a link that was never opened.
5. **Report, then fix with the person's consent.** A self-citation rewrite changes meaning, so show the proposed wording. Tag each finding `defect` (the text is wrong), `gap` (something required is absent) or `risk` (suggestive but allowed). Say what could not be checked: link liveness, the supplement if it is not in the folder, figure contents.

## Do not

- Write "anonymous" over a real name in one spot and leave another; search for every occurrence.
- Replace a repository link with another personal mirror; use an anonymizing service (for example anonymous.4open.science) and open the link in a clean browser.
- Post or update a non-anonymous preprint during review when the venue's policy bars it; read the current policy for the venue first.
- Treat the audit as a grade: about one finding in ten does not survive verification, so read each against the file.

## Checklist

- [ ] The person's names, affiliations, lab names and usernames were searched across source, comments and bibliography.
- [ ] Every self-citation reads in the third person ("Smith et al. [1] showed").
- [ ] No acknowledgements, grant numbers or funding text remain; no personal URLs.
- [ ] `pdfinfo` shows no author or institution; the PDF file name is neutral.
- [ ] The supplement and the anonymous code link were opened and contain no names, paths or licence headers with authors.

## Recovery

- A leak sits in a figure: redraw or crop it (the Figure agent owns drawing, `aster-figures`), then rebuild and recheck the PDF.
- The venue's policy is unclear: apply the common rules above, say so in the report, and ask the person to confirm against the call for papers.
- The names file is empty: run the pattern scan only and list the name search as not done.
