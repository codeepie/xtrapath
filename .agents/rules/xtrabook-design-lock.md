---
trigger: always_on
---

# XtraBook / xtrapath.com Locked Book Design & Production Rules

All LaTeX textbooks, workbooks, and KDP print-ready books generated in this workspace must follow these locked visual, typographic, and architectural specifications.

## 1. Living Feature & Rule Synchronization

- Whenever the user adds or approves a new book feature, macro, starter-page layout, trim adjustment, or visual rule, update **this file** (`.agents/rules/xtrabook-design-lock.md`) and `.agents/skills/kdp-original-book/SKILL.md` in the same task.
- Keep shared LaTeX preamble styles synchronized across:
  - `src/backend/routes/engine.py`
  - `src/viewmodel/book_script.js`
  - `books/tracing-the-dot-vol1/xbstyle.sty`

## 2. Locked Editorial Color Palette

- Paper & Ink: `papercream` `(250,247,240)`, `inknavy` `(27,45,66)`, `inkbody` `(44,53,66)`, `inkmuted` `(96,115,134)`
- Primary Accent: `tealband` `(27,128,121)`, `tealdeep` `(20,96,94)`
- Callouts: `sagebg`/`sageborder` (Key Idea), `amberbg`/`amberborder`/`ambertitle` (Worked Examples), `coralbg`/`coralborder`/`coraltitle` (Your Turn / Exercises), `cyanbg`/`cyanborder`/`cyantitle` (Visual Intuition)
- Plots & Diagrams: `plotblue` `(42,108,174)`, `plotred` `(214,72,62)`, `gridline` `(216,226,220)`, `goldstar` `(238,184,62)`

## 3. Unified Typography (Zero Font Mismatch)

- Use `mathpazo` + `tgpagella` Palatino serif (`\rmfamily`) across body text, chapter/section headings, starter-page card headers (`ABOUT THIS EDITION`, `HOW TO READ THIS BOOK`), title-page kickers (`TEACHER EDITION`, `MATHEMATICS SERIES`, `AUTHORED BY`), and running headers/footers.
- Avoid mixing sans-serif (`\sffamily`) headings on starter pages or chapter openers.
- Use `\linespread{1.16}`–`1.18`, `\setlength{\parindent}{0pt}`, `\raggedbottom`, and `\emergencystretch 1.5em`.

## 4. Amazon KDP Geometry & Zero Blank Pages

- Always use `twoside, openany` with `includehead, includefoot` and `headheight=24pt` (`>= 24pt` prevents `fancyhdr` warnings).
- Minimum safe margins:
  - Non-bleed (`6x9`, `5.5x8.5`, `7x10`, `8.5x11`): `inner >= 0.75in` (auto-scale to `0.875in`/`1.0in`/`1.125in` for 151/301/501+ pages), `outer >= 0.55in`, `top >= 0.65in`, `bottom >= 0.65in`.
  - Bleed (`8.5x11-bleed` or `bleed=True`): `outer >= 0.50in`, `top >= 0.50in`, `bottom >= 0.50in`, `inner >= 0.625in` from bleed paper edge.
- Redefine `\mainmatter` to `\clearpage\@mainmattertrue\pagenumbering{arabic}` and use `\clearpage` after frontmatter sections so no unintended blank pages are emitted.

## 5. Mirrored Headers, Clickable Footer & Chapter Opener

- **PDF Links:** Load `\usepackage[hidelinks, unicode]{hyperref}` (never `[draft]`) so URLs and TOC entries stay clickable in digital PDFs while printing cleanly with zero colored boxes.
- **Running Headers (`fancy`):**
  - Verso (`[LE]`/`[RE]`): square teal accent + small-caps book title on `[LE]`, small-caps `Chapter \thechapter` on `[RE]`.
  - Recto (`[LO]`/`[RO]`): muted small-caps `Chapter \thechapter` on `[LO]`, deep-teal italic `\rightmark` + diamond accent on `[RO]`.
  - Header Rule: zero-height `\vbox to 0pt` two-tone rule (`20pt` `tealdeep` `1.1pt` outer cap + `tealband!45` `0.45pt` hairline), guarded by `\ifdim\headrulewidth>0pt`.
- **Running Footers (`fancy`):**
  - `[LE]` / `[RO]`: bold `inknavy` page numeral flanked by a `1.1pt` vertical `tealband` bar.
  - `[RE]`: clickable `\href{https://xtrapath.com}{\color{tealdeep}xtrapath.com}`.
  - `[LO]`: italic book title.
  - Footer Rule: zero-height `\vbox to 0pt` hairline (`0.35pt`, `inknavy!16`), guarded by `\ifdim\footrulewidth>0pt`.
- **Chapter Opener (`plain` + `\@makechapterhead`):**
  - Top running header is blank (`\headrulewidth=0pt`); footer shows centered teal hairline ornaments flanking the page number.
  - `\@makechapterhead` renders the zero-padded numeral (`01`) on the left, a vertical teal divider, the bold `inknavy` serif chapter title on the right (without a redundant `CHAPTER 1` label), and a full-width two-tone underline rule.

## 6. Cards, Solutions, Diagrams & Space Utilization

- **Three-Zone Example Cards (`\xbWorkedExampleCard`, `\xbExampleCard`):** Top `0.60\linewidth` prompt + `0.36\linewidth` diagram split, horizontal divider, and `100%` full-width `\solstep`, display math, `\solcheck`, and `\solans` steps underneath.
- **TikZ Hygiene:** Pure TikZ/pgfplots only; pass `rounded corners=0pt` on inner icons/diagrams and use `preaction={fill=inknavy!10, rounded corners=..., transform canvas=...}` instead of `drop shadow` to prevent shadow leakage.
- **Edition Toggle:** Put all exercise answers inside `\begin{solution}...\end{solution}` so Student vs. Teacher editions switch cleanly from one codebase.
- **Space Utilization:** Fill starter pages purposefully (`titlepage.tex`, `copyright.tex`, `about_author.tex`, `how_to_use.tex`, `preface.tex`, `notation.tex`) with zero 75%-blank voids, and keep `0` `Overfull \hbox` (`>= 3pt`) and `0` `fancyhdr` warnings.

## 7. Amazon KDP Content & Metadata Compliance (G200672390)

- **100% Originality:** Rewrite every explanation, narrative hook, numerical setup, and proof from scratch. Never copy phrasing, problems, or diagrams from existing textbooks or exam archives, and never imply endorsement by trademarked exams or brands.
- **Accurate Metadata:** Titles, subtitles, frontmatter, and blurbs must match the actual volume scope (e.g., Volume 1 covers Points, Straight Lines, Triangle Centers, Loci, Pair of Straight Lines, and Transformations; do not promise Circles or Conics as main chapters).
- **Safe Links & Print Contrast:** All URLs (`https://xtrapath.com`) must point to real companion pages; keep body text legible (`10.5pt`–`11pt`), inner gutter `>= 0.75in` (`0.80in` recommended), and content strictly family-friendly.

## 8. Human Voice, Curiosity Hooks & Anti-AI Writing Protocol

- **Plain Classroom English:** Write in warm, direct English (12–20 word sentences, "you"/"we"). Prefer *"use"*, *"show"*, *"find"*, *"keep"*, *"split"*, *"turn"*, and *"check"* over heavy academic words (*"utilize"*, *"elucidate"*, *"ascertain"*, *"demonstrate"*).
- **Curiosity-First Openers:** Open every section with a concrete physical puzzle, paradox, or real-world failure before introducing formulas, and connect concepts intuitively (seesaw = section formula, leaky pipe = perpendicular distance, tilted camera = rotation matrix).
- **Banned AI Tells:** Never use *"delve," "delve into," "tapestry," "testament," "beacon," "realm," "in the realm of," "it is worth noting," "it is crucial to note," "crucial," "pivotal," "moreover," "furthermore," "consequently," "nevertheless," "nonetheless," "henceforth," "thusly," "thereby," "wherein," "aforementioned," "comprehensive," "seamless," "manifest," "elucidate," "ascertain," "utilize," "in conclusion," "in summary," "unlock the secrets," "master the art of," "underscore,"* or *"as we can see from the above."* Avoid repetitive adjective triplets and mechanical paragraph templates.

## 9. TikZ Geometric Precision & Visual Density

- **High Visual Density:** Pair every `KEY IDEA` card with a concept derivation figure, every worked example with a matching geometric/story figure, and include compact TikZ figures in exercises and solutions where helpful.
- **Exact Algebraic Coordinates:** Compute intersections, perpendicular feet, reflections, and grid boundaries algebraically before writing `\draw` commands. Plotted coordinates must match numerical values to scale.
- **Oblique Right-Angle Markers:** Never use axis-aligned squares on tilted lines; use TikZ `calc` (`$(F)!0.18cm!(P)$`, `$(F)!0.18cm!(A)$`) so perpendicular symbols sit flush against oblique lines.
- **Label Clearance:** Offset point labels away from lines/axes and use `fill=papercream, inner sep=1.2pt` (or matching card background) when labels sit over grid lines.
- **Vertical Stacking Fallback:** On `6x9` and `5.5x8.5` trims, never squeeze multi-column tables or wide multi-label diagrams into narrow side-by-side minipages if labels crowd or text shrinks. Stack the figure vertically (`\begin{center}...\end{center}`) above the full-width table or prose, and keep page flow balanced with zero half-empty voids.

## 10. Original Examples, 3-Tier Exercises & Pre-Output Checklist

- Favor clean Pythagorean triples ($(3,4,5)$, $(5,12,13)$, $(8,15,17)$), tidy rationals, and grounded everyday scenes.
- Structure chapter exercises (`chXX_exercises.tex`) and `\section{Answer Key}` (`chXX_solutions.tex`) into four fresh-page tiers (`\clearpage` before each tier via `\begin{xbExerciseTier}{...}` using `enumerate` so **each level restarts at `1`** without `Problem X.Y (...)` banners): **LEVEL 1: Foundations** (10 questions including 2 "No-Formula" visual challenges), **LEVEL 2: Applications & Traps** (10 questions), **LEVEL 3: Proof & Challenge** (6–8 questions with full proofs in `chXX_solutions.tex`), and **OBJECTIVE CHECK: Multiple-Choice Questions (MCQs)** (10 objective questions with 4 options `(A)`–`(D)` so the MCQ page fills cleanly).
- **Complete 5-Part Section Blueprint:** Every theory section (`secXX_*.tex`) must include: (1) a plain-English curiosity hook, (2) a step-by-step formula derivation and observed pattern paired with a pure-TikZ figure and `KEY IDEA` / `VISUAL INTUITION` card, (3) a **Tips & Tricks** block (`\begin{note}[Tips \& Tricks: ...]`) covering shortcuts, mental checks, and edge-case traps, (4) a `\xbWorkedExampleCard` with TikZ diagram and `\solstep` / `\solcheck` / `\solans`, and (5) a `\xbYourTurnCard` active-recall prompt at the end of the section.
- Before finalizing any `.tex` file, verify: (1) all equations/determinants/answers recomputed, (2) `\solcheck` / `\xbCheck` included in every worked example, (3) zero TikZ/LaTeX compilation or overlap issues, (4) natural human prose compliant with KDP guidelines.

