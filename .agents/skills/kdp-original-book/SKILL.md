---
name: kdp-original-book
description: >-
  Author original, Amazon KDP-ready books and workbooks in XtraBook from a
  subject syllabus or reference topic list without copying copyrighted
  structure, phrasing, examples, or artwork. Activate whenever the user asks to
  create a new book, chapter, workbook, or coloring/activity book inspired by a
  reference book or topic outline.
---

# Original KDP Book Authoring Workflow

Follow this procedure when building a book from a reference syllabus or topic list so the resulting manuscript is genuinely original, print-ready in XtraBook, and safe for Amazon KDP review.

## 1. Extract Concepts Only (Never Paraphrase Source Pages)

- If the user provides a reference book title, table of contents, or source excerpt:
  1. Distill only the underlying **concepts, formulas, and learning objectives** into a neutral topic checklist.
  2. **Do not** rewrite or paraphrase source paragraphs sentence-by-sentence.
  3. **Do not** mirror the reference book's exact chapter order, section names, title, or cover concept.
- Propose a distinct pedagogical angle before drafting chapters (for example: intuition-before-formalism, exam sprint workbook, visual geometry walkthrough, or guided activity book).

## 2. Design an Original Chapter & Sub-Page Plan

- Group topics into a fresh chapter sequence with:
  - **Main chapters**: Concept intuition, formal statements, worked examples, and key takeaways.
  - **Exercise sub-pages** (for textbooks/workbooks): Graduated practice sets with freshly invented numerical values, contexts, and step-by-step solutions inside `\begin{solution}...\end{solution}` so XtraBook's Student/Teacher edition toggle works automatically.
  - **Single-sided activity plates** (for coloring/tracing books): Bold TikZ vector plates followed by `\newpage\thispagestyle{empty}\mbox{}\newpage` to prevent bleed-through.

## 3. Write Original Prose & Problems in XtraBook LaTeX

- Keep prose simple, warm, and direct (12–20 word sentences, "you"/"we", plain words like *use*, *show*, *find*, *keep*, *check*; follow `.agents/skills/human-code-style/SKILL.md` and `.agents/rules/xtrabook-design-lock.md`). Never use banned AI/academic filler words (*delve*, *tapestry*, *testament*, *beacon*, *realm*, *crucial*, *pivotal*, *moreover*, *furthermore*, *consequently*, *nevertheless*, *nonetheless*, *henceforth*, *thusly*, *thereby*, *wherein*, *aforementioned*, *comprehensive*, *seamless*, *manifest*, *elucidate*, *ascertain*, *utilize*, *in conclusion*, *it is worth noting*).
- Open sections with concrete physical puzzles or paradoxes, derive every formula step-by-step from geometry and highlight the observed pattern, include a **Tips & Tricks** block (`\begin{note}[Tips \& Tricks: ...]`) with shortcuts and traps (such as quadrant errors in $\tan^{-1}(y/x)$), include a `\xbWorkedExampleCard` with `\solcheck` / `\xbCheck` in every worked example, and close every section with a `\xbYourTurnCard`.
- Use XtraBook's built-in page-breakable environments instead of manual unbreakable boxes:
  - `\begin{definition}...\end{definition}`
  - `\begin{theorem}...\end{theorem}`
  - `\begin{physicslaw}...\end{physicslaw}`
  - `\begin{example}...\end{example}`, `\begin{proof}...\end{proof}`
  - `\begin{exercise}...\end{exercise}`, `\begin{solution}...\end{solution}`
- Structure chapter exercises and `\section{Answer Key}` into four fresh-page tiers (`\clearpage` before every tier, with `enumerate` restarting from `1` in each level): **LEVEL 1: Foundations** (10 questions + 2 "No-Formula" challenges), **LEVEL 2: Applications & Traps** (10 questions), **LEVEL 3: Proof & Challenge** (6–8 questions), and **OBJECTIVE CHECK: Multiple-Choice Questions (MCQs)** (6+ objective questions). Include compact TikZ diagrams inside exercises and key concept definitions (e.g., Quadrant Sign Map) whenever visual clarity helps.
- Add `\index{Term}` entries on key concepts and `\printindex` at the end when building large reference textbooks.
- Never copy problem scenarios or constants from a reference text; invent new contexts (favoring clean Pythagorean triples and tidy rationals) and verify every arithmetic and algebraic step cleanly.

## 4. Generate 100% Original Vector Visuals (Pure TikZ / pgfplots)

- Author diagrams directly in `tikzpicture` or `pgfplots` (`\begin{axis}`), never copied raster graphics.
- Compute exact intersections, perpendicular feet, reflections, and boundary points algebraically; plotted points must match numerical coordinates to scale.
- For right-angle markers on tilted lines, use TikZ `calc` (`$(F)!0.18cm!(P)$`, `$(F)!0.18cm!(A)$`) rather than axis-aligned squares, and apply `fill=papercream, inner sep=1.2pt` (or matching card background) to labels over grid lines.
- On `6x9` and `5.5x8.5` trims, stack diagrams vertically above multi-column tables (`\begin{center}...\end{center}`) whenever side-by-side minipages would crowd labels, shrink table text, or leave awkward blank space below.
- Keep figures inside page width on `6x9` and `5.5x8.5` trims: use modest coordinates (`scale` fitting ~`10cm`) or wrap wide diagrams in `\resizebox{0.92\linewidth}{!}{...}`.
- Keep line weights print-crisp (`>= 0.8pt` for diagrams, `>= 2pt` black strokes for children's coloring plates).

## 5. Pre-Publish KDP & Quality Validation

Before declaring a manuscript or chapter complete:
1. Compile via XtraBook (`/api/compile_book` or Local Agent `:8989`) and confirm `success=True` with zero `Overfull \hbox` or undefined-reference warnings.
2. Verify book metadata (`title`, `subtitle`, `author`, `imprint`, `trim_size`, `bleed`) uses original naming distinct from any reference book.
3. Confirm no passage closely mirrors any source wording, and remind the user to disclose AI-assisted content accurately when asked on KDP setup.

## 6. Locked Design System, Typography & Layout Contract

Every volume in the XtraBook / `xtrapath.com` series must follow the locked design in `.agents/rules/xtrabook-design-lock.md`:

- **Palette:** Warm `papercream` (`250,247,240`), `inknavy` (`27,45,66`), `inkbody` (`44,53,66`), `inkmuted` (`96,115,134`), `tealband` (`27,128,121`), `tealdeep` (`20,96,94`), `sagebg`/`sageborder`, `amberbg`/`amberborder`/`ambertitle`, `coralbg`/`coralborder`/`coraltitle`, `cyanbg`/`cyanborder`/`cyantitle`, `plotblue`, `plotred`, `gridline`, `goldstar`.
- **Typography:** Unified `mathpazo` + `tgpagella` Palatino serif (`\rmfamily`) across body, titles, starter-page headings (`ABOUT THIS EDITION`, `HOW TO READ THIS BOOK`), and running headers/footers. Do not mix sans-serif labels into Palatino starter pages.
- **KDP Geometry & Zero Blank Pages:** Use `twoside, openany` with `includehead, includefoot`, `headheight=24pt`, KDP-safe outer/top/bottom margins (`>= 0.50in` on bleed trims), and `\def\mainmatter{\clearpage\@mainmattertrue\pagenumbering{arabic}}` so no empty verso pages appear between frontmatter and Chapter 1.
- **Mirrored Headers & Footers:** Two-tone outer-capped `\headrule` (`20pt` `tealdeep` + `tealband!45` hairline), clickable `\href{https://xtrapath.com}{\color{tealdeep}xtrapath.com}` on `\fancyfoot[RE]`, outer folio bars on `[LE]`/`[RO]`, blank top on `plain` chapter openers with centered hairline folio, and `empty` on blank plates.
- **Chapter Opener (`\@makechapterhead`):** Left zero-padded numeral (`01`) + vertical teal divider + bold `inknavy` serif title + two-tone underline rule, with no redundant `CHAPTER 1` label above the title.
- **Three-Zone Worked Example Cards (`\xbWorkedExampleCard`, `\xbExampleCard`):** Top problem prompt + diagram split, horizontal divider, and full-width `\solstep`, display math, `\solcheck`, and `\solans` blocks below.

## 7. Living Documentation Rule

Whenever a new book feature, macro, trim adjustment, or layout improvement is added and approved by the user, record that specification in both `.agents/rules/xtrabook-design-lock.md` and this `SKILL.md` so future chapters and volumes inherit it automatically.

