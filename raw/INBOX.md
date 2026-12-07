# raw/inbox/ — drop what you brought here

If you came to dissertation.ai with a finished dissertation, a folder of
analysis code, reference material, reports, slides, data — **copy all of it
into `raw/inbox/`, as it is**, after cloning. Zips are fine unzipped or not.
Nothing needs renaming or sorting; that is what `/ingest` does.

Then open this repository in an AI-enabled editor and run **`/ingest`**. It will:

- sort everything into `raw/<category>/` (your finished dissertation, your drafts, code, references, data …),
- keep anything private out of git (`raw/private/`, gitignored) and tell you,
- write `raw/MANIFEST.md` — what was kept, what was set aside, and why,
- build the knowledge base in `wiki/` from all of it, and
- write `wiki/analyses/ingest-report.md` — what it read, what it inferred, how
  confident it is, and what is still missing.

**`raw/inbox/` is gitignored.** Nothing you drop here can be committed or
pushed — not by you, not by the AI — until `/ingest` has sorted it into
`raw/<category>/`, and anything it sets aside in `raw/private/` stays out of
git for good. Never force-add (`git add -f`) anything in it. (This guide lives outside the folder, so a README in what you copy can never replace it and become committable.) If your folder
*might* contain anything with names, addresses or other identifiers, **check
this repository's visibility before you push anything** (it is shown beside
the repository's name on GitHub); if it does not say "Private", make it private (Settings →
General → Danger Zone → Change visibility). `/ingest` will tell you if it
found such material, but git history is not undone by a later move.

Nothing in `raw/inbox/` is read by anything until you run `/ingest`, which
moves each file it can place out of it. Besides `.dataimago-keep`, two things
may stay when it finishes: build leftovers (`.aux`, `.DS_Store` …) and a file
too large for git, which `raw/MANIFEST.md` records as such. Anything else still
there is waiting for your answer: `/ingest` asks you about it in its report,
and `npm run ingest:check` lists it and stays red until it has a place, so
nothing waits here unnoticed. A `.log` or
`.out` is a build leftover only when a `.tex`, `.Rnw` or `.qmd` of the same
name is beside it in its folder, or was moved out of that folder by `/ingest`
while the `.log` or `.out` was beside it: `/ingest` records that leftover in
`raw/MANIFEST.md` on the run that moved its source. Any other `.log` or `.out`
(a Stata or SAS log, or one you drop in after its source was moved out) is your
material: it stays listed until `/ingest` gives it a place or you answer its
question. If one you dropped in later is only build output, you may delete it
yourself, which clears the check; `/ingest` deletes nothing.

**No repository yet?** The same instructions work as a stand-alone prompt in
any capable AI session over the folder on your own machine:
[`.claude/skills/ingest/SKILL.md`](https://github.com/dataimago/dissertation-app-template/blob/main/.claude/skills/ingest/SKILL.md).
Run that way it only reads: it moves nothing, and writes `MANIFEST.md`, an
inventory and a report beside your folder. Once your repository exists, copy
the folder **and** those three files into `raw/inbox/`, side by side, and run
`/ingest`. It recognises the earlier run, sorts the folder, and keeps the gaps
you already answered.
