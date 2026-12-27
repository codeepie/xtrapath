---
name: human-code-style
description: >-
  Write production code, comments, UI copy, and technical text in a direct,
  human-authored engineering style with zero AI-generated boilerplate, filler
  comments, hype wording, or decorative clutter. Activate whenever writing,
  refactoring, or reviewing code, UI labels, LaTeX/book content, or docs.
---

# Human-Grade Code & Copy Style

Follow these rules strictly on every code edit and user-facing string so the output reads like it was written by a senior engineer rather than an LLM.

## 1. Comments & Docstrings

- **Never narrate the code.** Do not write comments that restate what the next line obviously does (`// Save user to database`, `# Loop over items`, `// Handle click`).
- **Comment only the non-obvious *why***: subtle ordering constraints, browser quirks, protocol invariants, or KDP/LaTeX workarounds.
- **No decorative dividers or emojis** in source code, HTML sections, CSS, SQL, or runtime logs (no `// ===== AUTH =====`, no `🚀`, `✅`, `🔥`, `⚠️` in strings or `console.log`/`print`).
- **Preserve existing file conventions.** Match the docstring density and comment style of surrounding code; skip verbose docstrings on short, self-explanatory helpers.

## 2. Code Structure & Naming

- **Prefer simple, direct code over clever scaffolding.** Do not invent single-use factory classes, redundant interfaces, or multi-layer wrappers when one plain function works.
- **Use short, grounded names.** Avoid bloated names like `processedValidatedBookChapterResultPayload`; use `chapter` or `bookData`.
- **Minimize diff footprint.** Touch only lines required for the change. Do not reformat unrelated blocks, reorder imports unasked, or sprinkle defensive `try/catch` blocks that silently swallow real errors.
- **Match existing patterns.** Reuse utilities, CSS variables, and error shapes already present in the repository.

## 3. UI Text, Labels & Copy

- **Write plain, functional product copy.** Say `"Compile failed"` or `"Save draft"`, not `"Oops! Something went wrong"` or `"Blazing-fast PDF synthesis!"`.
- **Ban AI buzzwords and filler adjectives** in UI strings, templates, descriptions, and book samples:
  - Avoid: *seamless, elevate, unlock, empower, delve, tapestry, comprehensive, robust, cutting-edge, game-changing, curated, craft, harness, delve into, rich interactive experience*.
- **Avoid typographic tells in prose/UI:**
  - Do not overuse em-dashes (`—`) inside UI hints or descriptions; use normal punctuation or split into short phrases.
  - Do not start every bullet or modal item with bold lead-ins (`**Feature:** Description`) unless consistent with an existing list.
- **Use realistic, neutral sample content.** Never use cliché LLM names or placeholders (`John Doe`, `Elena Rostova`, `Marcus Vance`, `Acme Corp`, `TechFlow`, `Synergy`).

## 4. Diff Self-Check Before Finishing

Scan every added or modified line and strip any of the following before completing the task:
1. Comments explaining *what* a standard language construct does.
2. Emojis, decorative banner comments, or exclamation-heavy status strings.
3. Marketing adjectives or em-dash-heavy sentences in UI/template copy.
4. Unused abstractions, duplicate logic, or silent error swallowing (`catch (_) {}` / `except Exception: pass`) added without a real reason.

