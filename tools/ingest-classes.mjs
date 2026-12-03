// Where /ingest files what an author brought, as far as a file's name decides it.
// This is the by-name half of the classification table in
// .claude/skills/ingest/SKILL.md (step 1); tools/ingest-check.test.mjs fails when
// the two disagree. A name is only the first signal: /ingest then takes a light
// look at a text file and reads the header row of a tabular one, and that look
// wins (a .csv with names and addresses is `private`, a .docx by the advisor is
// `advisor`). A file no rule names (a PDF, an image) is classified by what it is.
//
// `rows` lists the rows of the skill's table that name the rule. `to` is the
// folder. `toBeforeRecord`, where a rule has one, comes first while a finished
// dissertation is still being brought in (the lock exists and the list of its
// files has not been written yet), and only for a file the dissertation uses:
// a name cannot say that, so placeFor then gives both folders (`to` and
// `otherwise`) and /ingest decides by reading the dissertation's sources.

/** The list of the files of version 1.0, relative to raw/. /ingest writes it. */
export const VERSION_ONE_RECORD = 'inventory/version-1.0-files.txt';

/** The sources a LaTeX, knitr or Quarto build leaves a `.log` or `.out` beside. */
export const BUILD_SOURCES = ['.tex', '.Rnw', '.qmd'];

export const BY_NAME = [
  {
    class: 'byproduct',
    rows: ['byproduct'],
    to: null,
    what: 'build output; left out',
    extensions: ['.aux', '.bbl', '.blg', '.toc', '.synctex.gz'],
    names: ['.DS_Store', '.Rhistory'],
    folders: ['_site', '.quarto', '__pycache__'],
  },
  {
    // A .log or .out is build output only beside the source it was built
    // from: a Stata or SAS log, or a program's .out, is the author's material.
    // The name alone cannot say which, so this rule needs `hasSource`.
    class: 'byproduct',
    rows: ['byproduct'],
    to: null,
    what: 'build output beside its source; left out',
    extensions: ['.log', '.out'],
    besideSource: true,
  },
  {
    class: 'code',
    rows: ['code'],
    to: 'raw/code/',
    what: 'analysis code',
    // R, Python, Julia; Stata (.do, .ado), SAS (.sas), SPSS syntax (.sps)
    extensions: ['.R', '.Rmd', '.py', '.jl', '.do', '.ado', '.sas', '.sps'],
    names: ['DESCRIPTION', 'NAMESPACE', 'Makefile', 'renv.lock'],
  },
  {
    class: 'data',
    rows: ['data'],
    to: 'raw/data/',
    what: 'data; raw/private/ instead if its name or header row shows personal identifiers',
    extensions: ['.csv', '.tsv', '.xlsx', '.rds', '.rda', '.parquet', '.sav', '.dta', '.sas7bdat', '.json'],
  },
  {
    // A bibliography belongs to version 1.0 only while version 1.0 is being
    // brought in. Any other .bib is the author's references, in the folder the
    // documents attached at dissertation.ai also use.
    class: 'research',
    classBeforeRecord: 'manuscript',
    rows: ['manuscript', 'research'],
    to: 'raw/research/',
    toBeforeRecord: 'raw/manuscript/',
    what: 'your references',
    extensions: ['.bib'],
  },
  {
    class: 'drafts',
    classBeforeRecord: 'manuscript',
    rows: ['manuscript', 'drafts'],
    to: 'raw/drafts/',
    toBeforeRecord: 'raw/manuscript/',
    what: 'your own writing',
    extensions: ['.tex', '.Rnw', '.qmd', '.docx'],
  },
  {
    class: 'drafts',
    rows: ['drafts'],
    to: 'raw/drafts/',
    what: "your own writing; someone else's text goes by what it is",
    extensions: ['.md', '.txt'],
  },
  {
    class: 'thesis-formatting',
    classBeforeRecord: 'manuscript',
    rows: ['manuscript', 'thesis-formatting'],
    to: 'raw/thesis-formatting/',
    toBeforeRecord: 'raw/manuscript/',
    what: 'a class or style file',
    extensions: ['.cls', '.sty'],
  },
];

/**
 * Where a file goes by its name alone, or null when the name decides nothing.
 * `rel` is a path or a file name. `state` is `locked` (raw/manuscript/LOCKED.md
 * exists) and `recorded` (the list of the version 1.0 files exists). While a
 * dissertation is being brought in, a rule with a `toBeforeRecord` answers with
 * that folder as `to` and the rule's usual folder as `otherwise`: the first if
 * the dissertation uses the file, the second if it does not. Extensions match whatever their case, except that
 * a rule's own spelling wins first (`.R` and `.r` are both R). `hasSource`
 * says whether a `.log` or `.out` has its source beside it (sourceBeside
 * below); without it, the name of a `.log` or `.out` decides nothing.
 */
export function placeFor(rel, state = {}, hasSource = () => false) {
  const parts = String(rel).split('/');
  const name = parts[parts.length - 1];
  const lower = name.toLowerCase();
  const beforeRecord = Boolean(state.locked) && !state.recorded;
  for (const rule of BY_NAME) {
    const hit =
      (rule.folders ?? []).some((f) => parts.slice(0, -1).includes(f)) ||
      (rule.names ?? []).includes(name) ||
      (rule.extensions ?? []).some((e) => lower.endsWith(e.toLowerCase()) && lower.length > e.length);
    if (!hit) continue;
    if (rule.besideSource && !hasSource(rel)) continue;
    if (beforeRecord && rule.toBeforeRecord) {
      return { class: rule.classBeforeRecord, to: rule.toBeforeRecord, what: rule.what, otherwise: rule.to, otherwiseClass: rule.class };
    }
    return { class: rule.class, to: rule.to, what: rule.what };
  }
  return null;
}

/**
 * Is this file under raw/manuscript/ a file of version 1.0? `f` is its path
 * below that folder. The lock itself (LOCKED.md at the top of the folder), a
 * .gitkeep, build byproducts and every .log or .out are not: the list of
 * version 1.0 leaves them out, the check does not count them, and a folder
 * holding nothing else holds no dissertation. A .log or .out is never one,
 * with its source beside it (build output) or without (an author's log, which
 * is not the dissertation either). This is the one place that says so.
 */
export function isVersionOneFile(f, hasSource = () => false) {
  const parts = String(f).split('/');
  const name = parts[parts.length - 1];
  if (f === 'LOCKED.md' || name === '.gitkeep' || /\.(log|out)$/i.test(name)) return false;
  return placeFor(f, {}, hasSource)?.class !== 'byproduct';
}

/** A path without its last extension, the extension compared in lower case. */
const stemOf = (rel) => String(rel).replace(/\.[^./]+$/, '');

/**
 * For a list of paths, the `hasSource` test placeFor takes: does a file of the
 * same stem ending .tex, .Rnw or .qmd (any case) sit in the same folder?
 */
export function sourceBeside(paths) {
  const sources = new Set(
    [...paths].filter((p) => BUILD_SOURCES.some((e) => p.toLowerCase().endsWith(e.toLowerCase()))).map((p) => stemOf(p)),
  );
  return (rel) => sources.has(stemOf(rel));
}
