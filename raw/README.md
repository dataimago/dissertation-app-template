# raw/ — your source materials

Everything you brought, exactly as you brought it. The AI agent treats `raw/`
as **read-only**: it summarizes, analyzes, cites and links these files, and
never modifies them. That guarantee is what lets you put load-bearing source
material here — the PDFs you need verbatim, your committee's writings, your
institution's formatting rules, your finished dissertation — without an AI
session ever rewriting history.

The companion directory is `wiki/`. The AI **owns** `wiki/` and builds it
*from* `raw/` with one command: **`/ingest`**. Run it in a fresh clone, and
again whenever you add material.

## How material gets here

- **From dissertation.ai onboarding** — the documents you attached during the
  interview land in the category directories below.
- **From your own folders** — if you came with a finished dissertation, a
  folder of analysis, reports, slides, data: if the folder might hold anything
  private, check the repository's visibility first (it is shown beside the
  repository's name on GitHub) and make it private if it does not say "Private", then copy all of it
  into **`raw/inbox/`** after cloning (see `raw/INBOX.md`; the inbox
  is gitignored, so nothing is committed until it has been sorted) and run
  `/ingest`. It sorts everything into the categories, keeps anything private
  out of git, and writes `MANIFEST.md`.
- **Later** — drop new files into the matching category (or `inbox/`) and run
  `/ingest` again.

## Categories

| Directory | What it holds |
|---|---|
| `inbox/` | The drop zone. `/ingest` sorts what is in it; a file it cannot place waits there with its question to you, and `npm run ingest:check` is red while anything in it is unsorted. Build leftovers and a file too large for git may stay. |
| `manuscript/` | Your finished dissertation, if you imported one: the PDF and/or sources (`.tex`, `.Rnw`, `.docx`), `.bib`, class files. `LOCKED.md` marks it as authoritative **version 1.0**; `/import-manuscript` derives the editable `.qmd` chapters from it. Once `/ingest` has listed its files (`inventory/version-1.0-files.txt`), nothing is added to it: what you bring later goes to `drafts/`, `research/` or `thesis-formatting/`. The one exception is a file you name as left out of version 1.0: after your yes, `/ingest` moves it in and adds it to that list, with your words. The original files of version 1.0, under `raw/manuscript/` or in a referenced repository, are never edited; in the chapters `/import-manuscript` derives from them (the `.qmd` files in the folder on the `chapters:` line of `node tools/book-home.mjs`), an AI assistant does not rewrite or "improve" the text on its own initiative, but a revision the author asks for is made there, written only after they have seen the new wording and said yes, and changes the line `version: "1.0"` at the top of each revised chapter to `version: "1.1"`; where this sentence and `raw/manuscript/LOCKED.md` differ, `LOCKED.md` governs. |
| `drafts/` | Your own writing that is not a finished dissertation: a prospectus, chapter drafts, outlines, notes (`.md`, `.txt`, `.docx`, `.tex`, `.qmd`), and anything you write after version 1.0. Read-only like the rest of `raw/`: the chapters you work on are in your thesis book, and when you ask, your AI assistant proposes a chapter made from a draft and creates it after your yes. |
| `code/` | Analysis code that is not an R package: R, Python and Julia scripts, Stata do-files (`.do`, `.ado`), SAS programs (`.sas`), SPSS syntax (`.sps`), a Makefile. A real R package is linked as a submodule or referenced from the spec instead. |
| `research/` | Papers and materials your dissertation engages with — sources you cite, methods you extend, prior work you compare to — and your reference lists (`.bib`), whether you attached them at dissertation.ai or dropped them in the inbox. The main README's "Your references" says how they reach your thesis. |
| `advisor/` | Writings by your advisor and committee members; shapes how your AI assistant models the prose your committee expects. |
| `style/` | Exemplar dissertations or papers whose structure, voice, or formatting you want to emulate. |
| `background/` | Reports, talks (as PDF), blog posts, course readings, methodological references that shape your thinking but aren't cited. |
| `thesis-formatting/` | Your institution's formatting guidelines, and a class or style file (`.cls`, `.sty`) that is not part of a finished dissertation. The guidelines are used to adapt the `house` profile when `classFile.type` is `generated`: `/thesis-format` turns it into a profile for the house thesis class that you check against the guide, and `thesis.profile` in the book's `_quarto.yml` makes your PDF follow it. |
| `data/` | Data files. They are **listed and characterised from their headers only**, never opened further. A data file gets a `wiki/sources/` page that holds only its name and what its header row says: its contents are never summarized. |
| `private/` | Anything with names, addresses, identifiers, or that you flag. **Gitignored; the AI is denied from reading it.** If `/ingest` put anything here, check this repository's visibility before you push; if it does not say "Private", make it private. |
| `MANIFEST.md` | What you brought, where each item went, what was set aside and why. Written by `/ingest`. |
| `inventory/` | `corpus-inventory.yaml` — every claim `/ingest` made about your material, each with its evidence and a confidence, and the list of gaps (what is missing and why it matters). With a finished dissertation, also `version-1.0-files.txt`: the names of the files that are version 1.0. |

The categories are a seed, not a schema: add a directory for anything new
(`interviews/`, `regulatory-filings/`, …) with a short `README.md`, and run
`/ingest`.

## File-type notes

- **PDFs** are preferred for papers and institutional documents. Word files
  are accepted (`/import-manuscript` and `/ingest` read them via pandoc), but
  PDF is more robust.
- **Markdown and plain text** are fine for notes and transcripts.
- **Slides** — export to PDF.
- **Images** (PNG / JPEG / WebP) for figure sources and scanned pages.

## Size

- Files over ~50 MB are set aside with a pointer rather than committed; Git
  LFS is the remedy if you need them in the repository (`git lfs track`
  writes the rule to a `.gitattributes` file).
- Above ~100 MB of cumulative `raw/` content, use LFS for `raw/**/*.pdf`.
