---
name: ingest
description: The first act after cloning, and any time raw/ changes — classify everything the author brought (raw/ and raw/inbox/), keep private material out of git, write raw/MANIFEST.md and the corpus inventory, build wiki/ from all of it (one sources/ page per source, then the synthesis pages), read the author's linked R package and wiki/generated/ in place and propose pages and bibliography entries from them one by one (written only once accepted; never under wiki/generated/), propose refinements to the spec's prospective fields from an imported manuscript (never applied until the author confirms; never invented), and end with wiki/analyses/ingest-report.md plus one work item per gap. Idempotent. Use for "ingest", "seed the wiki", "I added files to raw/", or a fresh clone with an empty wiki.
---

# /ingest — from what the author brought to a knowledge base

One skill, three doors. Whether the author arrived with interview answers and
a few uploads, a folder of everything, or an R package, this is how `raw/`
becomes `wiki/`. Read `KNOWLEDGE.md` first; it is the contract this skill
executes. Run `node tools/book-home.mjs` second: its `home:` line, never the
spec's `source` fields, says the layout, and `home: referenced` means the
author's whole dissertation is a repository of its own, read in place.
Whether a finished dissertation was imported is said by the lock,
`raw/manuscript/LOCKED.md`, not by a spec field. Then read
`dataimago-spec.yaml`, for the author's interview answers (step 4, step 5)
and the referenced repository's address (`source.referencedRepo`). The re-run mode is **not** a spec field: it is the rule in
`KNOWLEDGE.md` (merge by default; `/ingest --bootstrap` to overwrite seeded
pages, `wiki/log.md` excepted). An R-package repo whose spec carries `vertical.rpkg.knowledge.wikiMode`
is honoured; a dissertation spec never gains that field.

Never modify a file's contents under `raw/`. Never open `raw/private/`. Never
read a data file beyond its header row. Never fabricate. Every `<date>` this
skill writes is the day of the run as `YYYY-MM-DD` (`2026-12-03`), in a
record, a manifest or a status alike; a work item's id and file name (step 6)
carry it without dashes.

**Stand-alone use (no repository yet).** This file also works as a prompt in
any capable AI session over a folder on the author's machine. Then **classify
and record only**: read the folder as if it were `raw/inbox/`, but do not
move, rename, copy or delete any file, run no git command, and create no
`.dataimago/`. In step 1 the "Goes to" column becomes where each file *would*
go. There is no lock to read in a bare folder: ask the author whether it holds
a finished dissertation, and classify it as being brought in (step 1, "Version
1.0 is filled once") only if they say yes. Write `MANIFEST.md` (with `Status: stand-alone` at the top),
`inventory/corpus-inventory.yaml` and `ingest-report.md` *beside* the folder,
not inside it. There is no `wiki/` to build yet: stop after step 2 and write
the report. When the repository exists, the folder and those three files go
into `raw/inbox/` together, and `/ingest` runs in full, reusing them (step 0).

## 0. Orient (2 min)

- `wiki/index.md` exists? Read it and the newest 5 `log.md` entries (the first
  five: `wiki/log.md` is newest first: each entry is added at the top, and no entry is ever changed or removed); this is a
  re-run. Merge by default: never overwrite a page marked `curated: true`,
  never a page with no `generator:` line. Invoked as `/ingest --bootstrap`,
  overwrite seeded pages (those whose `generator:` is
  `dissertation-app-template/ingest`) too, `wiki/log.md` excepted (step 4).
- Run `node tools/ingest-sources.mjs`: it names what you read beyond `raw/`
  (step 3, "From the R package and the generator's pages"). Under `package:`,
  the files of the author's R package: the one `node tools/book-home.mjs`
  names on its `package folder:` line (a new R package) or its
  `linked package:` line (an existing package the author linked). In either case
  `/ingest` reads it in place and never changes it: no file is written, moved
  or committed there. Under `generated:`, the pages `dataimago::ai()` writes in
  `wiki/generated/<package>/`: read them, never write anything under
  `wiki/generated/`. Each `not yours to edit:` line is a page whose
  `generator:` is another's: never edit it, even with `--bootstrap`. Only a
  page whose `generator:` is exactly `dissertation-app-template/ingest` is
  yours to re-seed. A `none` line says why that list is empty (no files under
  `package:`, no pages under `generated:`); put it in the report as it is
  printed. One `none` line is the exception: where `node tools/book-home.mjs`
  prints `home: referenced`, the `package: none` line says only that no R
  package is linked, and the author's referenced repository is still read in
  place (the last bullet of this step).
- `npm run ingest:check` lists files unsorted in `raw/inbox/`? Then step 1 applies in full
  to them: the author dropped something to sort. Otherwise step 1 only
  re-checks, whatever else the inbox holds (a build byproduct, or a file too
  large for git that the manifest records, stays there and is not new
  material). The check lists each unsorted file with the place its name
  alone would give it (the rules in `tools/ingest-classes.mjs`, the by-name half
  of step 1's table): a starting point, checked file by file in step 1.
- A finished dissertation? Note which of three states `raw/manuscript/` is in;
  step 1 ("Version 1.0 is filled once") acts on it. **No lock**
  (`raw/manuscript/LOCKED.md` absent): nothing is ever filed there. **Being
  brought in** (the lock exists, `raw/inventory/version-1.0-files.txt` does
  not): the dissertation's files are filed there. **Recorded** (that file
  exists): the folder is closed, and nothing more is filed there.
- `raw/inbox/` holds a `MANIFEST.md` whose top says `Status: stand-alone`
  (with `ingest-report.md` and `inventory/corpus-inventory.yaml` beside it)?
  That is the author's earlier stand-alone run, not material: read all three
  first and never classify them. Step 1 still runs in full on the folder,
  using the stand-alone manifest's "would go to" column as a starting point
  and checking each row. Step 2 starts from the stand-alone inventory: point
  each claim's evidence at the file's new path, drop any claim whose evidence
  is gone, and keep every gap the author has since answered as answered,
  citing their answer. Then move the three files, unedited, to
  `raw/inventory/stand-alone/` as the record of that run.
- `node tools/book-home.mjs` prints `home: referenced` (the author's whole
  dissertation is already a repository, at the address in
  `source.referencedRepo`)? Read it in place — clone it read-only beside this repo if it is
  not already there — and treat its tree as the inbox; nothing is copied in.

## 1. Classify (the archive rule: classify everything, store what is safe)

Walk every file under `raw/inbox/` (or the referenced repo) and every file
already under `raw/`, except an earlier stand-alone run's three files
(step 0). Assign one class per file, by extension and name first,
then a light look at text files and **only the header row** of tabular ones:

| Class | Signals | Goes to |
|---|---|---|
| `manuscript` | **only while a finished dissertation is being brought in** (step 0), **and only the dissertation's own files**: its sources (`.tex`, `.Rnw`, `.qmd`, `.docx`), a PDF whose name or first page says dissertation/thesis, and what the sources use: `.bib`, `.cls`, `.sty`, figures they reference. A file with one of these extensions that the dissertation does not use goes by the rows below | `raw/manuscript/` |
| `drafts` | the author's own writing that is not a finished dissertation being brought in: a prospectus, chapter drafts, outlines, notes in `.md` or `.txt`; and `.tex`, `.Rnw`, `.qmd`, `.docx` by the author when there is no lock or version 1.0 is already recorded | `raw/drafts/` |
| `code` | `.R`, `.Rmd` scripts, `DESCRIPTION`/`NAMESPACE` (a package), `.py`, `.jl`, Stata `.do` and `.ado`, SAS `.sas`, SPSS syntax `.sps`, `Makefile`, `renv.lock` | `raw/code/` (a real R package is not filed here: see the rules below the table) |
| `research` | papers, articles, other people's PDFs; the author's reference list, a `.bib` (a reference-manager export, or any `.bib` that is not part of a finished dissertation being brought in) | `raw/research/` |
| `advisor` | writings by names matching `vertical.dissertation.advisors` | `raw/advisor/` |
| `style` | exemplar dissertations/papers the author named as models | `raw/style/` |
| `background` | reports, blog posts, slides (PDF), course readings, methodological references | `raw/background/` |
| `thesis-formatting` | institutional formatting guidelines, sample front matter; a class or style file (`.cls`, `.sty`) that is not part of a finished dissertation being brought in | `raw/thesis-formatting/` |
| `data` | `.csv`, `.tsv`, `.xlsx`, `.rds`, `.rda`, `.parquet`, `.sav`, `.dta`, `.sas7bdat`, `.json` data dumps | `raw/data/` — listed and characterised (rows unknown, columns from the header), never opened further |
| `private` | any file whose **name or header row** suggests personal identifiers — name, address, email, phone, SSN, student id, DOB, IP — and anything the author flags | `raw/private/` (gitignored) |
| `byproduct` | `.aux`, `.bbl`, `.blg`, `.toc`, `.synctex.gz`, `_site/`, `.quarto/`, `__pycache__/`, `.Rhistory`, `.DS_Store`; `.log` and `.out` only beside a file of the same stem ending .tex, .Rnw or .qmd (in `raw/inbox/`, also once you have moved that file out of the same inbox folder, but only with a manifest row of its own, written on that run: `raw/MANIFEST.md` below): a Stata or SAS log, or a program's `.out`, with no such file (or with one that left the inbox on an earlier run, before this `.log` or `.out` arrived) is not a byproduct: it is the author's output, filed `code` to `raw/code/`, beside it, when a script of the same stem (ending .do, .sas, .sps, .R, .py or .jl: the `code` row) came with it; with no such script, it is `unknown` and you ask the author where it belongs | excluded (left out of git; pointer only; one found in `raw/inbox/` stays there) |
| `unknown` | anything else | ask the author in the report; leave in `raw/inbox/`, where `npm run ingest:check` keeps it listed until it has a place (step 6) |

A real R package (a folder holding a `DESCRIPTION`) is not copied into
`raw/`: it is this repository's R package (`source.rPackage`, read in place as
step 0 says) or part of the referenced repository. Where you find one:

- **In the referenced repository**: leave it there, and note it in
  `raw/inventory/corpus-inventory.yaml` (an `analysis` claim: its path, with
  its `DESCRIPTION` as evidence) and in the report.
- **In `raw/inbox/`**: leave it there, unsorted. Give it one `raw/MANIFEST.md`
  row: class `code`, its location `raw/inbox/<folder>/`, kept in git `no:
  waiting for your answer`, and as the why the question whether to link it as
  this repository's R package or file it in `raw/code/<folder>/` as code. Ask
  the same in the report, and note it in `raw/inventory/corpus-inventory.yaml`
  as above. It is filed only on the author's answer.

Rules: when a manuscript exists as both source (`.tex`/`.Rnw`) and rendered
(`.tex` beside `.Rnw`, or PDF), keep both and mark the source primary. Data
referenced by absolute paths outside the repo is a **gap**, not an error. A
file over 50 MB is excluded with a pointer unless the author asks; note that
Git LFS is the remedy. Move files (`git mv` for tracked ones) — never rename
the file itself, never edit it. If a category's folder is missing (an older
repository has no `raw/drafts/`), create it. `raw/inbox/` is gitignored, so what the
author dropped is untracked until you move it: only files placed in a
category become trackable, on the author's next commit, and `raw/private/`
never does. Do not commit or push during this step.

Private material is set aside when `raw/MANIFEST.md` has a `no: private` row,
from this run or an earlier one. A file you move to `raw/private/` gets that
row. If private material is set aside, check the repository's visibility
(`gh repo view --json visibility`); the report's first sentence depends on what
it says (below).

A file's name is the first signal, not the last. A `.md` or `.docx` that is
someone else's text goes by what it is (`research`, `advisor`, `background`),
not to `raw/drafts/`. A file over 50 MB that stays in the inbox gets a manifest
row whose "Now at" is exactly `raw/inbox/<its path>` and whose "Kept in git?"
is exactly `no: too large`; that row, and nothing else you write, is what lets
`npm run ingest:check` pass with the file still there.

**Version 1.0 is filled once.** `raw/manuscript/` holds the author's finished
dissertation and nothing else. By the state step 0 found:

- **No lock.** File nothing in `raw/manuscript/`. The author is still writing,
  and their own writing is `drafts`. If a draft reads like a complete
  dissertation (a title page, every chapter), keep it in `raw/drafts/`, say so
  in the report and ask the author; never write a lock yourself.
- **Being brought in.** The dissertation's files go to `raw/manuscript/`: its
  main source, what that source pulls in (`\input`, `\include`,
  `\bibliography`, `\documentclass`, its figures) and its PDF. An extension
  does not make a file part of the dissertation: for each `.tex`, `.Rnw`,
  `.qmd`, `.docx`, `.bib`, `.cls` and `.sty`, `npm run ingest:check` prints
  two folders, `raw/manuscript/` if the dissertation uses the file and its
  usual folder otherwise. Read the main source to find out which. The author's
  other writing (notes, a prospectus, a later paper) is `drafts`, a
  bibliography the dissertation does not cite from is `research`, a class it
  does not load is `thesis-formatting`. If you cannot tell whether the
  dissertation uses a file, leave it in the inbox and ask: once the record is
  written, a file filed here by mistake is part of version 1.0.
  When the inbox is sorted, and `raw/manuscript/` holds at least one file of
  the dissertation, write `raw/inventory/version-1.0-files.txt`: a first
  line `# The files of version 1.0, recorded by /ingest on <date>`, then one
  line per file under `raw/manuscript/`, as its path relative to that folder,
  sorted, leaving out `LOCKED.md`, `.gitkeep`, build byproducts and every `.log` or `.out` (the
  `byproduct` row, and a log with no source beside it: none is part of
  version 1.0, and the check does not count them). Write it too, with no file
  lines, when `node tools/book-home.mjs` prints `home: referenced` (the
  dissertation stays in the referenced repository). Whether the folder holds a file of the dissertation is the
  check's to say, by the same rule that leaves files out of the record
  (`LOCKED.md`, the `.gitkeep` every repository starts with, build
  byproducts and every `.log` or `.out` are not one): if `npm run ingest:check` prints `no file of a
  dissertation is in it yet` and `node tools/book-home.mjs` does not print
  `home: referenced`, version 1.0 has not arrived: write no record. Say so in the report and in
  the hand-off (step 7): the author puts the dissertation's files in
  `raw/inbox/` and runs `/ingest` again, which files them here and writes the
  record. Until then `/import-manuscript` is not the next step: it has nothing
  to derive chapters from. One case is different: the
  folder already holds files of the dissertation, the record is missing, and `raw/MANIFEST.md`
  shows an earlier ingest (its Status line is no longer the template's
  `Status: no ingest yet.`). That
  repository was set up before this record existed. Show the author the list
  you would write, from what the folder holds now, in the same form and
  leaving out the same files (`LOCKED.md`, `.gitkeep`, build byproducts, every
  `.log` or `.out`), and
  write it only after their yes: what is in the folder now may hold a file
  that was never part of version 1.0. If they say a file in it is not, leave
  its line out; the check then reports that file as added after version 1.0,
  and it is moved as below, after a yes. Until they answer, write no record,
  say so in the report, and file nothing in `raw/manuscript/`. Either way
  sort the inbox as **recorded**: nothing new goes to `raw/manuscript/`.
- **Recorded.** Nothing is added to `raw/manuscript/`, by you or by a
  classification. What arrives now is filed by the table's other rows: a `.bib`
  to `raw/research/`, the author's `.tex`, `.Rnw`, `.qmd`, `.docx` and a later
  PDF of the dissertation to `raw/drafts/`, a `.cls` or `.sty` to
  `raw/thesis-formatting/`. The one way in is the author saying, in their own
  words, that a named file belonged to version 1.0 and was left out: confirm
  the file with them, move it, and append two lines to the record: the comment
  `# added <date>: <path> ("<their words>")` and, below it, the file's path
  relative to `raw/manuscript/`. Change no other line of the record.

`npm run ingest:check` compares the folder with the record (`LOCKED.md`,
`.gitkeep`, build byproducts and every `.log` or `.out` aside). Either difference is the author's to
settle: you change nothing in `raw/manuscript/`, and nothing in the record,
until they have answered.

A file it reports as added after version 1.0 was recorded was put there by hand
or by an earlier ingest. Tell the author which files and the folder you propose
for each (the check prints the one its name gives; the table decides), and move
them only after a yes, one quoted path at a time (a name may hold spaces or
parentheses): with `git mv` if git tracks the file (`git ls-files
--error-unmatch "raw/manuscript/<file>"` succeeds), with plain `mv` if it does
not (a file copied in by hand is untracked, and `git mv` refuses it). Move a
file only when nothing is at the destination path, for `mv` and `git mv` alike:
check first (`test -e "<destination>"` fails), because plain `mv` replaces a
file that is already there without a word, and the author's yes was to the
move, not to losing that file. If something is there, stop and ask the author
what they want; never replace it and never pick another name yourself. `git mv`
stages the move and nothing else; tell the author it is staged. Do not commit.

A file it reports as missing may have been removed on purpose. Show the author
the paths and ask which it is. If they want it back, find the last commit that
has it, quoting the path in every command (a name may hold spaces or
parentheses): `git rev-list -1 HEAD -- "raw/manuscript/<file>"` is the last
commit that touched the path; the file is in that commit, or, if that commit
deleted it (`git cat-file -e "<commit>:raw/manuscript/<file>"` fails), in its
parent `<commit>^`. Show them the command, `git restore --source=<commit>
--worktree -- "raw/manuscript/<file>"` with that commit, and run it only after a
yes. It writes that one file in the work tree and stages nothing: staging and
committing it are the author's. If git never had the file (the first command
prints nothing), say so and stop: only the author can supply it. If they say
they meant to remove it, replace its line in the record with the comment
`# removed <date>: <path> ("<their words>")` and change no other line; the
record changes on their word and never to make the check pass. Until they answer, the check
stays red and the report says why.

Then write **`raw/MANIFEST.md`**: the table from its template, one row per
item as the author brought it — class, new location, kept in git (yes / no:
private / no: byproduct / no: too large / no: git ignores .log files), why. The Item cell of a file from the inbox is its path there, `raw/inbox/<its path>`, alone in its
cell: that is how the check knows a `.log` or `.out` left in the inbox had its
source beside it before you moved the source. A `.log` or `.out` that stays in
`raw/inbox/` after `/ingest` moved its source out of the same folder is excused
only by a manifest row of its own, which the ingest that moved the source
writes: its path in the inbox, alone in its cell, and `no: byproduct`. A later
run never writes a `no: byproduct` row for a `.log` or `.out` that arrived after
its source was moved out: that file is unsorted, whatever the source's row says.
Such a late file goes by the `byproduct` row of the table in step 1 like any
other `.log` or `.out` with no source beside it: a Stata or SAS log with a
script of the same stem is `code`; any other is `unknown`, and your question
tells the author that if it is only build output they may delete it, which
clears the check. You delete nothing.
The row of a byproduct that stays in the inbox says "Now at"
`raw/inbox/<its path>` and "Kept in git?" `no: byproduct`.
A file left in the inbox for
the author's answer gets a row too: class `unknown`, its location
`raw/inbox/<its path>`, kept in git `no: waiting for your answer`, and the
question as the why; that row does not make the check pass. Write the new location as the
path from the repository root, alone in its cell (`raw/research/refs.bib`):
`npm run ingest:check` counts a file as listed only when a cell is exactly its
path. A folder the author brought as one item may have one row, its path ending
in a slash (`raw/code/project/`), which lists every file under it; a category
itself (`raw/code/`) lists nothing. "Kept in git?" says where the file will be,
not what is committed: a file moved into a category that git tracks and not yet committed is
`yes`, because committing it is the author's (say so in the report). A file moved to `raw/private/` is `no: private`, and the report never asks the author to commit it. A `.log` filed in a category
(an author's Stata or SAS log) is `no: git ignores .log files`: git ignores
every `.log`, so a build log never enters history by accident. If the author
wants theirs in the repository, the report gives them the command to add it
themselves, `git add -f -- "raw/<category>/<file>.log"` with its path filled
in; you never run it. Keep the shipped file's form: its heading
`# raw/ manifest`, its paragraph, the table's header row and the
`Categories:` paragraph. Its line `Status: no ingest yet.` becomes two lines,
`Status: ingested` and `Last ingest: <date>` (`Status: stand-alone` in a
stand-alone run). On a re-run, rewrite
`raw/MANIFEST.md` whole: keep every row of an earlier run, its "Now at" updated
if the file has moved since, add a row for each new item, and drop no row of a
file that is still somewhere under `raw/`. If anything went to `raw/private/`, list each path in
`.dataimago/content.yaml` under `spec.containment`. The template ships no such
file: create it in this form, and in one that exists add the paths to
`spec.containment` (creating that list if absent) and change nothing else:

```yaml
apiVersion: dataimago.ai/v1alpha1
kind: ContentManifest
metadata:
  id: <metadata.name in dataimago-spec.yaml>
spec:
  # Files /ingest set aside in raw/private/: listed by path so nothing opens them.
  containment:
    - raw/private/<file>
```

One line per file, the path from the repository root; a path already listed
is not added twice.
If private material is set aside, also put one sentence at the top of the
report, by what the visibility check found. When none is, the check is not run
and the report has no such sentence. The sentences:

- `PUBLIC`: **this repository is public: make it private before you push**
  (Settings → General → Danger Zone → Change visibility).
- `INTERNAL`: **this repository is visible to everyone in your organization:
  make it private before you push** (same place).
- The check failed or gave anything else: **check that this repository is
  private before you push** (the label beside its name on GitHub; if it is not
  "Private", change it in Settings → General → Danger Zone → Change
  visibility).
- `PRIVATE`: **the set-aside files stay out of git and this repository is
  private, so its visibility needs no change** (it is a sentence to write like
  the other three, and no warning).

## 2. Inventory

Write `raw/inventory/corpus-inventory.yaml`: `metadata` (name, `subject:
dissertation-corpus` or `r-package`, `catalogedAt`, `sourceRoots`), then every
claim you can support — identity (title, author, institution, degree, year),
manuscript structure (chapters, front/back matter), bibliography (files,
entry counts), analysis (entry points, dependencies), data (assets, columns,
`piiRisk`), related work — each as `{value, confidence: high|medium|low,
evidence: [{path, line?}]}`. **Evidence or silence**: a value you cannot cite
becomes an entry in `gaps[]` (`{what, whyItMatters, howToSupply}`) instead.
One entry never covers two gaps: a value you cannot cite has its own (the
degree and the year are two entries), and so has a kind of claim above of which
you can name no value at all (no bibliography, say). Deterministic ordering;
only `catalogedAt` changes on an identical re-run.
A file set aside as private gets no claim in
`raw/inventory/corpus-inventory.yaml`: its record is its `no: private` row in
`raw/MANIFEST.md` and the containment list in `.dataimago/content.yaml`, and the
inventory never repeats its name or its columns. In a stand-alone run this holds
for every file you class `private`.

## 3. Sources pages

One `wiki/sources/<slug>.md` per ingestable source in `manuscript/`,
`drafts/`, `research/`, `advisor/`, `style/`, `background/`, `thesis-formatting/`, and
per code entry point: frontmatter per `KNOWLEDGE.md` (`sources: [raw/…]`,
`curated: false`, `generator: dissertation-app-template/ingest`), then what it
is, its claims or purpose, method, key quotes with page references, and how it
relates to the project. A draft's page says what it is and how far along (a
prospectus, an outline, a chapter draft), its argument, and what it cites; it
is the author's own text, so summarize it and never rewrite it. A `.bib` file gets **one** page listing its entries
(count, year range, the ten most-cited-looking), not one page per entry. A
data file gets a `wiki/sources/` page that holds only its name and what its
header row says: its contents are never summarized. Delegate long sources to
the `literature-synthesizer` agent, several in parallel. A page that already
exists and is protected (see step 0) is left alone; update its `sources:` only
if the path moved.

### From the R package and the generator's pages

Only when step 0's `node tools/ingest-sources.mjs` listed files under
`package:` or `generated:`. Read those files and no others in the package
(never its `data/`, its `inst/extdata/` or its book). Then **propose; do not
write**:

1. Write `raw/inventory/package-proposals.md`: a table with the columns
   `Id | Proposal | Rests on | Status`, one row per proposal. On a re-run, keep
   every row already there with its status, and write `proposed` only for a
   new row: the record is the author's answers, and `/ingest` never changes an
   `accepted` or `refused` status without the author saying so in this
   session. A proposal is a page on the author's side of `wiki/` (a `sources/`
   page for a file of the package, a `methods/` page for what a documented
   function computes, or a `[[link]]` from one of your pages to a page under
   `wiki/generated/`), or a bibliography entry (the package's own citation,
   from `inst/CITATION` or `DESCRIPTION`, or an entry of a vignette's `.bib`).
   The `Proposal` cell is the page's path (`wiki/methods/fit-model.md`) or the
   entry's key; `Rests on` names the files. For a link, the `Proposal` cell is
   the path of your page that would carry it (a link is proposed as a row of
   its own, and `Rests on` names the page under `wiki/generated/` it links
   to). For a bibliography entry, the key is the one its file gives (a
   vignette's `.bib` key, a key in `inst/CITATION`); when `inst/CITATION` or
   `DESCRIPTION` gives none, propose the key `R-<Package>` (the `Package:`
   field of `DESCRIPTION`, as `knitr::write_bib` names a package's entry), and
   the author may change it: the row records the key they chose. A page states
   what the package's documentation says. It never states the author's
   argument, findings or contribution: no `arguments/`, `findings/` or
   `overview.md` text comes from the package. A page under `wiki/generated/`
   worth keeping is proposed as a copy on the author's side with your own
   frontmatter, never edited where it is.
2. Ask the author **one by one**: show each proposal (the text you would
   write, and what it rests on) and ask accept or refuse. For a bibliography
   proposal, show the one BibTeX entry it would add (built as "Add my
   references to the thesis" in `AGENTS.md` says), whole, with its key. Record
   each answer in its row: `accepted <date>` or `refused <date>`. A proposal
   not yet answered stays `proposed`.
3. Write only what was accepted: each accepted page, outside
   `wiki/generated/`, with `generator: dissertation-app-template/ingest` and
   `sources:` naming the files it rests on. You write no bibliography entry:
   an accepted one is listed in the report, and when the author asks "Add my
   references to the thesis", that request (`AGENTS.md`) reads the `accepted`
   rows of this record and proposes the `references.bib` edit, by the same key
   rules as a `.bib` in `raw/research/`. Only an `accepted` row whose
   `Proposal` is a citation key is a bibliography entry; a row whose
   `Proposal` is a `wiki/` path is a page and is left out of "Add my
   references to the thesis".
4. A refused row is not asked again on a re-run; the author reopens it by
   asking, or by changing its `Status` back to `proposed`.

`npm run ingest:check` refuses what crosses this border: anything changed
under `wiki/generated/` since the last commit, a changed page whose
`generator:` is not `dissertation-app-template/ingest`, and a page of yours
that rests on the package or `wiki/generated/` with no `accepted` row in
`raw/inventory/package-proposals.md`. A red border result is reported to the
author, never cleared by you: copy each `put back:` line into the report, with
the path it names. Those commands are the author's to run. You never run
`git add`, `git commit`, `git restore`, `git rm` or `git clean` yourself for
this: you never run them, before or after a yes.

## 4. Synthesis

A field of `dataimago-spec.yaml` still holding the template's prompt or
placeholder (such as "What is the central question your dissertation answers?"
or "Your University") is unset, not an interview answer: nothing is taken from
it.

From the sources pages and the author's interview answers in
`dataimago-spec.yaml`, seed or update: `wiki/overview.md` (the project in one
page — for an imported dissertation, from its abstract; its `sources:` names
the sources pages it rests on, and for what it takes from the interview
answers, such as the working title and the research question, its `sources:`
names `dataimago-spec.yaml`; never an empty list: with nothing to cite, write
no overview and open a gap), `wiki/glossary.md` (the field's terms: the terms
the sources pages define, each with the page that defines it in `sources:`;
the spec holds no list of terms; when no sources page defines a term, write no
glossary and open a gap), and the research-domain pages `theories/`, `methods/`,
`findings/`, `arguments/` — one page per distinct idea the sources support,
each with `sources:`. Then `wiki/index.md` (catalog, with a `Status:` line
naming this ingest) and an entry in `wiki/log.md` for this run (the log is
newest first: each entry is added at the top, and no entry is ever changed or removed).
`wiki/index.md` and `wiki/log.md` are the wiki's own catalog and history and
rest on no source: their `type:` is `index` and `log`, and neither has a
`sources:` line. In every other respect they are seeded pages like any other:
`curated: false` and `generator: dissertation-app-template/ingest`. Those two
lines never make `wiki/log.md` one to overwrite: on every run, `--bootstrap`
included, an entry is added at its top and the entries already there stay as
written.

## 5. Propose refinements to the spec (imported dissertation only)

Only if `raw/manuscript/LOCKED.md` exists. The lock decides, not the spec: a
spec may carry `vertical.dissertation.thesis.manuscript.status: locked-v1`
(the hub's short door writes it) or have no such field at all, and either way
this step runs when the lock is there and is skipped when it is not. The
fields it compares are the spec's prospective fields under
`vertical.dissertation.thesis`: `researchQuestion`, `background`,
`contribution`, `chapters` and `methodology.summary`. The hub's short door may
have filled them from what the author pasted, their abstract and their
chapter titles; those are the author's words, not placeholders. A field
still holding the template's prompt (such as "What is the central question
your dissertation answers?" or the stock chapter list) is unset: its proposal
gives `(unset: the template's prompt)` in place of the author's text. A field
the spec does not have is not added: say so in the report as a gap.
**Propose; do not write.** Do not edit `dataimago-spec.yaml` in this pass.

Compare each of those fields with the manuscript itself: a sharper research
question from the introduction, chapter titles and ids matched to the table of
contents, a methodology summary from the methods chapter. Where the manuscript
supports a better version, record a proposal: the field, **the author's
current text, verbatim**, the proposed text, its `confidence` and `evidence`
(`{path, line}`), in the inventory under `proposals[]` with an id
(`refine-<field>`), and list it in the report (step 6). **Never invent** a
value the manuscript does not support — open a gap instead — and never touch
other spec fields.

Apply a proposal only when the author confirms it, in their own words, in this
session or a later one ("apply refine-researchQuestion", or an edited version
of it). Then write exactly what they confirmed to `dataimago-spec.yaml`, mark
the proposal `applied` (or `declined`) in the inventory with the date, and
add an entry to `wiki/log.md`. A re-run never re-proposes a declined refinement
unless the manuscript has changed.

## 6. The report, and the gaps as work

Write `wiki/analyses/ingest-report.md` **for the author, not for the machine**.
On a re-run, rewrite the report whole, for the state the repository is in now
(what this run found, did and still needs); the history of runs is
`wiki/log.md`. Its `type:` is `analysis` and its `sources:` names the records
it is written from: `raw/MANIFEST.md` and
`raw/inventory/corpus-inventory.yaml`, and
`raw/inventory/package-proposals.md` too when that file exists, since the
report lists its proposals. It names no other path: a file of the R package or
of `wiki/generated/` there turns the check red. The report runs in
this order. If private material is set aside, its first sentence is the
visibility sentence of step 1 and its second says that private material was set
aside. Then the scene — what you found in their folder in plain terms, what you
could read, what you could not, what you inferred and how sure you are — then
the counts, then the gaps, each with why it matters and how to supply it. For
an imported dissertation,
add **Proposed refinements to your answers**: for each proposal, your words
and the proposed text side by side, the evidence, and how to accept, edit or
decline it; nothing in it has been applied yet. In a repository,
`node tools/ingest-sources.mjs` prints a `package:` and a `generated:` line on
every run, so the report always has **What I read from your package**: for each of the two, either the
label `package:` or `generated:` with each file it listed under it, or its
`none` line as printed, which begins with that label already: write no second
label above it; then each proposal from
`raw/inventory/package-proposals.md` with its status, the pages written because
the author accepted them, and the accepted bibliography entries still to be
copied in by "Add my references to the thesis". When it listed no file under
either, you write no `raw/inventory/package-proposals.md`, and one from an
earlier run is left as it is: the section holds the `none` lines, and the
proposals of an earlier run, if that file is already there. If any `.bib` is in
`raw/research/`, add **Your references**: each file with its entry count, that
the thesis cites from `references.bib` in the book folder (`node tools/book-home.mjs`
names it) and not from `raw/`,
and that asking "add my references to the thesis" copies the entries there
(`AGENTS.md`, "When the user asks for help"); `/ingest` itself writes nothing in
the book. If any draft is in `raw/drafts/`, say that it is kept there unchanged
and that a chapter can be started from it on request.

A gap is an entry of `gaps[]` in the inventory (step 2): wherever this skill
says to open one, or calls something a gap, it goes there. A file waiting in
`raw/inbox/` for the author's answer is not a gap and gets no work item. For
each gap, file a work item
in `.dataimago/work/wi-<YYYYMMDD>-<slug>.yaml` (the date without dashes, the
slug a few words of the gap in kebab case), so the punch list lives where work
lives. This repository holds no work-item schema: write exactly these fields,
the form the dissertation.ai hub uses, and no others:

```yaml
apiVersion: dataimago.ai/v1alpha1
kind: WorkItem
metadata:
  id: wi-<YYYYMMDD>-<slug>
  createdBy: ai
  createdAt: <date>
spec:
  title: "<the gap, in one line>"
  type: task
  body: |
    <what is missing (the gap's what), why it matters (whyItMatters), how to
    supply it (howToSupply)>
deps:
  discoveredFrom: ingest
state:
  status: open
```

On a re-run, a gap that already has a work item gets no second one.

End with `npm run ingest:check` and paste the line that begins
`ingest-check:` (the count) into the report; `npm run` prints its own lines
before it, which are not the count. It can be red for four reasons, and each has its own answer:

- **Un-ingested files** in a category: either ingest them or list them in
  `MANIFEST.md` with a reason. Never leave it red for this.
- **Files unsorted in `raw/inbox/`**: give each its place (step 1). A file you
  could not classify stays in the inbox with your question in the report, and
  then the check stays red until the author answers: that is what it is for.
  Say so in the report and in the hand-off, with the number of files waiting.
  The row with your question does not make an inbox file pass, and you never
  claim the ingest is complete while one waits. Only a byproduct (a `.log` or
  `.out` left when you moved its source out needs the row of its own that
  step 1 describes, written on that run), or a file too large for git recorded
  as step 1 says, may stay.
- **`raw/manuscript/` differs from the record of version 1.0**: step 1,
  "Version 1.0 is filled once". It needs the author's yes, so report it.
- **The border in `wiki/`**: step 3, "From the R package and the generator's
  pages". Report each refused path with its `put back:` line; never clear it
  yourself. If the check says the border could not be checked (git did not
  answer inside this repository), report that with git's message: it is the
  author's to fix, and the ingest is not complete until the check can see the
  border.

## 7. Hand-off

Tell the author, in three lines: what is now in `wiki/`, what needs them (the
gaps, any file still waiting in `raw/inbox/` for their answer, and any
proposal from their package still `proposed`), and — if
`raw/manuscript/LOCKED.md` exists, `raw/inventory/version-1.0-files.txt` exists
(with the dissertation's files in it, or with none because
`node tools/book-home.mjs` prints `home: referenced`) and no `.qmd` chapters do — that the next step is `/import-manuscript`,
but only when there is a book folder to import into. Run
`node tools/book-home.mjs` first. If it prints `no book folder: …`, or does
not run, the next step is not `/import-manuscript` (it would import nothing):
tell the author the message after the colon, or the message in
`src/copy/book-home-not-run.txt`. If it prints `home: package` and the folder
on its `package folder:` line is empty here (the submodule is not checked
out), the book is not on disk: the next step is `git submodule update --init`
from the top of the repository, then `/import-manuscript`. If the
lock exists and version 1.0 has not arrived (step 1: `npm run ingest:check`
prints `no file of a dissertation is in it yet` and `node tools/book-home.mjs`
does not print `home: referenced`), the
next step is theirs, never
`/import-manuscript`: the dissertation's files go in `raw/inbox/`, then
`/ingest` again.
