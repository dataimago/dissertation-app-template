// The pristine raw/ files the tests' throwaway repositories start from, as
// this template ships them. The tests never copy these from the live
// repository: /ingest rewrites raw/MANIFEST.md on every run and the author may
// extend raw/.ingestignore, and an author's CI runs `npm test` after both.
// tools/ingest-fixtures.test.mjs checks, in the template repository only, that
// these equal the shipped files.

/** @type {Record<string, string>} */
export const PRISTINE = {
  'raw/MANIFEST.md': `# raw/ manifest

Status: no ingest yet.

\`/ingest\` writes this file. It lists everything you brought, where each item
now lives, and — for anything set aside — why:

| Item (as you brought it) | Classified as | Now at | Kept in git? | Why |
|---|---|---|---|---|

Categories: \`manuscript\` (a finished dissertation, version 1.0) · \`drafts\`
(your own writing) · \`code\` · \`research\` (papers you engage with, and your
reference lists) ·
\`advisor\` · \`style\` · \`background\` · \`thesis-formatting\` · \`data\` ·
\`private\` (never committed) · \`byproduct\` (build output; excluded) ·
\`unknown\` (asks you; stays in \`raw/inbox/\` until you answer).
`,
  'raw/.ingestignore': `# Files under raw/ that /ingest and the completeness check may skip.
# Everything else under raw/ must be cited by a wiki page's \`sources:\` or
# listed in raw/MANIFEST.md as excluded — that is what "ingested" means.
**/.gitkeep
**/.dataimago-keep
# The template's own guides. Not \`**/README.md\`: an author's README is their
# material and must be cited or listed like any other file.
README.md
INBOX.md
PRIVATE.md
MANIFEST.md
manuscript/LOCKED.md
.ingestignore
# raw/inbox/ is not here, and a line for it would not be honoured: a file still
# in the inbox is unsorted, and \`npm run ingest:check\` says so until /ingest has
# given it a place.
private/**
inventory/**
# Build byproducts. A .log or .out is not listed here: it is build output only
# beside a .tex, .Rnw or .qmd of the same stem, a rule tools/ingest-check.mjs
# applies itself, and a Stata or SAS log is the author's material.
**/*.aux
**/*.bbl
**/*.blg
**/*.toc
**/*.synctex.gz
**/_site/**
**/.quarto/**
**/__pycache__/**
**/.DS_Store
**/.Rhistory
`,
  // the guides: skipped by the ignore list, so their words do not matter here
  'raw/README.md': '# raw/ (a fixture)\n',
  'raw/INBOX.md': '# raw/inbox/ (a fixture)\n',
  'raw/PRIVATE.md': '# raw/private/ (a fixture)\n',
  'raw/inbox/.dataimago-keep': '',
  'raw/drafts/.gitkeep': '',
};
