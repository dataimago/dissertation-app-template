# Knowledge Base Manual

How the AI maintains **your** research knowledge base — house style, scoped to
one author. Read at the start of knowledge-work sessions. The project's name,
your name, and your field are in `dataimago-spec.yaml`; this manual does not
repeat them.

## Layout

```
raw/          your sources — the AI reads, never edits
  inbox/        drop what you brought here; /ingest sorts it, and what it cannot place waits here for your answer
  manuscript/   your finished dissertation, if you imported one (LOCKED.md = v1.0)
  drafts/       your own writing that is not a finished dissertation: prospectus, chapter drafts, notes
  code/         analysis code you brought that is not an R package (R, Python, Stata, SAS, SPSS …)
  research/     papers and materials your dissertation engages with, and your reference lists (.bib)
  advisor/      writings by your advisor and committee
  style/        exemplars whose voice or structure you want to emulate
  background/   style guides, course readings, methodological references
  thesis-formatting/  your institution's formatting guidelines
  data/         data files, listed and characterised — never opened beyond headers
  private/      anything with names, addresses, identifiers — gitignored, never read
  MANIFEST.md   what you brought, where it went, what was set aside and why
  inventory/    corpus-inventory.yaml — every claim /ingest made, with evidence;
                version-1.0-files.txt — the files of a finished dissertation
wiki/         the structured knowledge the AI maintains from raw/ — you own this
  index.md      catalog + status line
  log.md        what changed, newest first: each entry is added at the top, and no entry is ever changed or removed
  overview.md   the project in one page
  glossary.md   your field's terms
  sources/      one page per source: claims, method, key quotes with page refs
  theories/  methods/  findings/  arguments/    the research domain's synthesis pages
  analyses/     synthesized themes, comparisons, open questions; ingest-report.md
  connections/  how ideas (or your app ↔ package) relate
  generated/    <package>/: dataimago::ai()'s pages about your R package, which it
                rewrites; /ingest reads them and never writes here
thesis/       your chapters as .qmd (no R package, or an existing one; a referenced repository's once /import-manuscript makes them; a new R package's are in its ui/www/)
```

## Workflows

- **Ingest (`/ingest`)** — the first act after cloning, and any time `raw/`
  changes: classify what is in `raw/` (and `raw/inbox/`), write `raw/MANIFEST.md`
  and `raw/inventory/corpus-inventory.yaml`, write one `wiki/sources/` page per
  source, seed the synthesis pages, and end with `wiki/analyses/ingest-report.md`
  plus one work item per gap. A file waiting in `raw/inbox/` for the author's
  answer is not a gap and gets no work item. When
  `node tools/ingest-sources.mjs` lists a file under `package:` or `generated:`
  (your R package, or `dataimago::ai()`'s pages about it), it also reads those
  files, in place and without changing them, and proposes pages and
  bibliography entries from them one by one in `raw/inventory/package-proposals.md`: it writes a page only after
  your yes, keeps your answers on a re-run, and an entry you accepted reaches
  `references.bib` when you ask "Add my references to the thesis".
  Idempotent: re-run it whenever you add material.
- **Import manuscript (`/import-manuscript`)** — only if `raw/manuscript/LOCKED.md`
  exists: derive version 1.0 of your chapters as `.qmd` from your sources
  (`.tex`, `.Rnw`, `.docx`; PDF last). `raw/manuscript/` stays authoritative.
  The lock alone is not enough: it follows once `npm run ingest:check` no
  longer prints `no file of a dissertation is in it yet`, or when the
  dissertation stays in a referenced repository (`node tools/book-home.mjs`
  prints `home: referenced`); until then, put the dissertation's files in
  `raw/inbox/` and run `/ingest` again.
- **Query** — answer from `wiki/` with citations; offer to file the answer in
  `analyses/`.
- **Write** — ground each claim in a wiki page or source (read `writing/STYLE.md`
  first); flag unsupported claims rather than smoothing them over.
- **Lint** — orphan pages, broken `[[links]]`, pages other than
  `index.md` and `log.md` with no `sources:`, `raw/` files no page cites, files
  still unsorted in `raw/inbox/`, and files added to
  `raw/manuscript/` after version 1.0 was recorded (`npm run ingest:check`).
  A `.log` or `.out` that stays in `raw/inbox/` after `/ingest` moved its source
  out of the same folder is excused only by a manifest row of its own, which the
  ingest that moved the source writes: its path in the inbox, alone in its cell,
  and `no: byproduct`. A later run never writes a `no: byproduct` row for a
  `.log` or `.out` that arrived after its source was moved out: that file is
  unsorted, whatever the source's row says.

## Page contract

Every wiki page has YAML frontmatter:

```yaml
---
title: …
type: source | theory | method | finding | argument | analysis | connection | overview | glossary | index | log
created: YYYY-MM-DD
updated: YYYY-MM-DD
sources: [raw/research/rubin-1976.pdf]     # raw/ paths this page rests on, wiki pages, a path node tools/ingest-sources.mjs lists (packages/r-packages/…, wiki/generated/…), or dataimago-spec.yaml for your interview answers; never an empty list (index.md and log.md have no sources: line)
tags: [..]
curated: false                              # set true once you have edited it — /ingest then never overwrites it
generator: dissertation-app-template/ingest # on seeded pages only
---
```

and a `## Related pages` block of `[[page-name]]` links. One fact, one page;
kebab-case filenames; no orphans.

`wiki/index.md` and `wiki/log.md` are the wiki's own catalog and history and
rest on no source: their `type:` is `index` and `log`, and neither has a
`sources:` line. In every other respect they are seeded pages like any other:
`curated: false` and `generator: dissertation-app-template/ingest`. Those two
lines never make `wiki/log.md` one to overwrite: on every run, `--bootstrap`
included, an entry is added at its top and the entries already there stay as
written.

`sources:` is what makes provenance machine-checkable: on any other page, a
missing `sources:` makes it a guess.

## Rules

- You own `wiki/`; you never modify `raw/`. The skills make these writes under `raw/`, each only when it says, and no others:

  1. `/ingest` moves each file it can place out of `raw/inbox/` into its category, on each run (creating a category folder an older repository lacks); a build byproduct, a file too large for git and a file waiting for the author's answer stay there. It never edits a file's contents.
  2. `/ingest` keeps its own records, which are not the author's files, on each run: `raw/MANIFEST.md`, `raw/inventory/corpus-inventory.yaml` and `raw/inventory/package-proposals.md` (each proposal from the R package and the author's answer to it; not written when `node tools/ingest-sources.mjs` lists no file under `package:` or `generated:`, and one from an earlier run is then left as it is); and it moves an earlier stand-alone run's three files, unedited, to `raw/inventory/stand-alone/`.
  3. `/ingest` writes `raw/inventory/version-1.0-files.txt`, the record of version 1.0, once: when it has filed a finished dissertation in `raw/manuscript/`, or with no file lines when `node tools/book-home.mjs` prints `home: referenced`. In a repository set up before that record existed, it writes it only after the author has seen the list and said yes.
  4. After the author's yes, `/ingest` moves a file that was added to `raw/manuscript/` after version 1.0 was recorded out to the folder it belongs in.
  5. After the author's yes, `/ingest` puts back a version 1.0 file that is missing from `raw/manuscript/`, with `git restore --source=<commit> --worktree -- "raw/manuscript/<file>"`, as git has it, byte for byte. That is not a rewrite of the manuscript, and the AI never commits or stages it.
  6. When the author says, in their own words, that a named file belonged to version 1.0 and was left out, `/ingest` moves that file into `raw/manuscript/` after their yes and appends two lines to the record: `# added <date>: <path> ("<their words>")` and the file's path.
  7. When the author says they meant to remove a version 1.0 file that is missing, `/ingest` replaces its line in the record with `# removed <date>: <path> ("<their words>")`.
  8. `/import-manuscript` appends one paragraph to `raw/manuscript/LOCKED.md` naming the working copy it made.

  Beyond these, a skill creates or changes no other file under `raw/`.
- **Evidence or silence.** A claim you cannot cite to a `raw/` path (and, where
  it matters, a line or page) does not go in the wiki; open a gap instead. A
  page you accepted from your R package may also cite a path that
  `node tools/ingest-sources.mjs` lists: a file of the package or a page under
  `wiki/generated/`. Such a page says what the package's documentation says,
  never your argument, findings or contribution. What you answered at the
  interview (the working title, the research question) may be cited as
  `dataimago-spec.yaml`: it is your word, not evidence about your sources.
  A field of `dataimago-spec.yaml` still holding the template's prompt or
  placeholder (such as "What is the central question your dissertation
  answers?" or "Your University") is unset, not an interview answer: nothing is
  taken from it.
- Never open `raw/private/` (the harness is denied from it) and never read a
  data file beyond its header row. A file set aside as private gets no claim in
  `raw/inventory/corpus-inventory.yaml`: its record is its `no: private` row in
  `raw/MANIFEST.md` and the containment list in `.dataimago/content.yaml`, and
  the inventory never repeats its name or its columns.
- If `raw/manuscript/LOCKED.md` exists it governs: the manuscript is authoritative
  v1.0 — cite it, summarize it, derive from it.
  The original files of version 1.0, under `raw/manuscript/` or in a referenced repository, are never edited; in the chapters `/import-manuscript` derives from them (the `.qmd` files in the folder on the `chapters:` line of `node tools/book-home.mjs`), an AI assistant does not rewrite or "improve" the text on its own initiative, but a revision the author asks for is made there, written only after they have seen the new wording and said yes, and changes the line `version: "1.0"` at the top of each revised chapter to `version: "1.1"`; where this sentence and `raw/manuscript/LOCKED.md` differ, `LOCKED.md` governs.
- Never fabricate a citation or a result.
- Re-runs merge by default: `/ingest` never overwrites a page marked
  `curated: true` or a page with no `generator:` line; `/ingest --bootstrap`
  overwrites seeded pages too, `wiki/log.md` excepted. Either way it never writes under
  `wiki/generated/` and never edits a page whose `generator:` is not its own
  (`dissertation-app-template/ingest`); `npm run ingest:check` says so if one
  was changed. This is a rule of this manual, not a field of
  your spec. `log.md` is newest first: each entry is added at the top, and no entry is ever changed or removed.

## The site's look

The published knowledge site takes its theme and fonts from the dataimago
neutral design system, `@dataimago/css-neutral`: Noto Sans throughout, a
light and a dark theme, contrast that meets WCAG AA. They are copies, made by
`dataimago-sync` at the version `wiki/.dataimago/design.json` pins:
`wiki/assets/neutral-light.scss`, `wiki/assets/neutral-dark.scss` and
`wiki/assets/fonts/`. Each copied text file starts with a "do not edit" line
naming that version. The fonts are served from your site, not from Google.

- **Never edit the copies.** The `Design sync check` workflow fails if one
  changes. A rule of your own goes in `wiki/assets/site.scss`, the site's own
  layer over the theme.
- **To upgrade**, change `version` in `wiki/.dataimago/design.json` to a newer
  release, then from `wiki/` run
  `npx -p @dataimago/css-neutral@<version> dataimago-sync` and commit what it
  writes. Render the site and look before you push: a release can change how
  pages look.
- **To go your own way**, delete `wiki/.dataimago/design.json`. The check then
  skips, the files are yours to edit, and nothing else depends on them.

## Sovereignty

This knowledge base is yours. Nothing here is shared upstream without your
action. Keep restricted data out of `wiki/`: summarize structure, never
sensitive content. If `/ingest` moved anything into `raw/private/`, check this
repository's visibility before you push (it is shown beside the repository's
name on GitHub); if it does not say "Private", make it private (Settings →
General → Danger Zone → Change visibility).
