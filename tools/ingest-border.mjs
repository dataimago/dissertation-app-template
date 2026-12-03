// The border /ingest keeps in wiki/, and what it may read beyond raw/.
//
// The rule is the framework's (dataimago-design, wiki/patterns/
// seeded-vs-curated-content.md, "Amendment 2026-11-30"); this file is how the
// template holds /ingest to it:
//
// - wiki/generated/<package>/ is dataimago::ai()'s. /ingest reads it and
//   proposes around it; it never writes there, whatever a page's line says.
// - A page whose `generator:` is not /ingest's own exact value
//   (INGEST_GENERATOR) is not /ingest's to edit, wherever it sits. A prefix or
//   a lookalike of that value is another generator.
// - A page /ingest writes from the author's R package or from the generator's
//   pages is one the author accepted: it is the Proposal of a row in PROPOSALS
//   whose Status starts with `accepted`.
//
// tools/ingest-sources.mjs prints what /ingest may read; tools/ingest-check.mjs
// (`npm run ingest:check`) refuses a result that crossed the border. Node
// alone, no dependency; git only for the border check.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** The generator's part of the wiki: one folder per package ai() documents. */
export const GENERATED = 'wiki/generated';
/** The `generator:` value of a page /ingest seeds. Compared exactly. */
export const INGEST_GENERATOR = 'dissertation-app-template/ingest';
/** /ingest's record of what it proposed from the package and what was answered. */
export const PROPOSALS = 'raw/inventory/package-proposals.md';
/** Where the author's R package sits (tools/book-home.mjs names exactly this form). */
const PACKAGES = 'packages/r-packages/';

const isPage = (rel) => /\.(md|qmd)$/.test(rel);

/** A page's YAML frontmatter as text, or null when it has none. */
function frontmatter(text) {
  const m = String(text).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---(\n|$)/);
  return m ? m[1] : null;
}

/** The page's `generator:` value (unquoted, comment dropped), or null. */
export function generatorOf(text) {
  const fm = frontmatter(text);
  const m = fm?.match(/^generator:[ \t]*(.*)$/m);
  if (!m) return null;
  const value = m[1].replace(/[ \t]+#.*$/, '').trim().replace(/^(["'])(.*)\1$/, '$2');
  return value === '' ? null : value;
}

/** The paths in a page's `sources:` (block list or flow list), as written. */
export function sourcesOf(text) {
  const fm = frontmatter(text);
  if (fm === null) return [];
  // The block form is told by which pattern matched, never by whether the
  // capture holds a newline: a one-item list as the last field holds none.
  const block = fm.match(/^sources:\s*\n((?:\s+-\s+.*\n?)+)/m);
  const flow = block ? null : fm.match(/^sources:\s*\[(.*)\]/m);
  if (!block && !flow) return [];
  const items = block ? block[1].split('\n').map((l) => l.replace(/^\s*-\s*/, '').trim()) : flow[1].split(',').map((x) => x.trim());
  return items.map((it) => it.replace(/^["']|["']$/g, '')).filter(Boolean);
}

/** Regular files under `dir` (relative to `root`), never through a link, sorted. */
function files(root, dir, keep = () => true) {
  const out = [];
  const walk = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const child = `${rel}/${e.name}`;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(child);
      else if (e.isFile() && keep(child)) out.push(child);
    }
  };
  if (isDir(root, dir)) walk(dir);
  return out.sort();
}
const isDir = (root, rel) => {
  try {
    return lstatSync(join(root, rel)).isDirectory();
  } catch {
    return false;
  }
};
const isLink = (root, rel) => {
  try {
    return lstatSync(join(root, rel)).isSymbolicLink();
  } catch {
    return false;
  }
};
const isFile = (root, rel) => {
  try {
    return lstatSync(join(root, rel)).isFile();
  } catch {
    return false;
  }
};

/**
 * What /ingest reads from an R package at `folder`: DESCRIPTION, the README,
 * inst/CITATION, the roxygen documentation (man/*.Rd, or, when there is none,
 * the R/ files that carry roxygen comments) and the vignettes. Never data/,
 * inst/extdata/, the book (ui/www/) or anything reached through a link.
 * @returns {{ status: 'ok', files: string[] } | { status: 'not-checked-out' | 'not-an-r-package' }}
 */
export function packageFiles(root, folder) {
  if (!isDir(root, folder) || readdirSync(join(root, folder)).length === 0) return { status: 'not-checked-out' };
  if (!isFile(root, `${folder}/DESCRIPTION`)) return { status: 'not-an-r-package' };
  const top = ['DESCRIPTION', 'README.md', 'README.Rmd', 'README.qmd', 'README', 'inst/CITATION'].map((f) => `${folder}/${f}`).filter((f) => isFile(root, f));
  const man = files(root, `${folder}/man`, (f) => /^[^/]+\.Rd$/.test(f.slice(folder.length + 5)));
  const roxygen = man.length
    ? []
    : files(root, `${folder}/R`, (f) => /^[^/]+\.[Rr]$/.test(f.slice(folder.length + 3)) && /^[ \t]*#'/m.test(readFileSync(join(root, f), 'utf8')));
  const vignettes = files(root, `${folder}/vignettes`, (f) => /\.(Rmd|qmd|Rnw|md|bib)$/.test(f));
  return { status: 'ok', files: [...top, ...man, ...roxygen, ...vignettes].sort() };
}

/** Every file under wiki/generated/ (no links followed), or null when the folder does not exist. */
export function generatedFiles(root) {
  return isDir(root, GENERATED) ? files(root, GENERATED) : null;
}

/** Pages outside wiki/generated/ whose generator is not /ingest's: [{ path, generator }]. */
export function foreignPages(root) {
  return files(root, 'wiki', (f) => isPage(f) && !f.startsWith(`${GENERATED}/`))
    .map((path) => ({ path, generator: generatorOf(readFileSync(join(root, path), 'utf8')) }))
    .filter((p) => p.generator !== null && p.generator !== INGEST_GENERATOR);
}

/**
 * The Proposals whose row in PROPOSALS has a Status starting with `accepted`:
 * the Proposal cell only (the column the header row names, the second when
 * there is no header), never an Id or a Rests on cell.
 */
function acceptedProposals(root) {
  if (!isFile(root, PROPOSALS)) return new Set();
  const accepted = new Set();
  let column = 1;
  for (const row of readFileSync(join(root, PROPOSALS), 'utf8').split('\n')) {
    if (!row.trim().startsWith('|')) continue;
    const cells = row.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim().replace(/^`|`$/g, ''));
    const header = cells.findIndex((c) => /^proposal$/i.test(c));
    if (header !== -1) { column = header; continue; }
    if (/^accepted\b/i.test(cells[cells.length - 1] ?? '') && cells[column]) accepted.add(cells[column]);
  }
  return accepted;
}

/**
 * Pages /ingest wrote (its own generator) that rest on the package or the
 * generator's pages and that the author did not accept.
 */
export function unacceptedPages(root) {
  const accepted = acceptedProposals(root);
  return files(root, 'wiki', (f) => isPage(f) && !f.startsWith(`${GENERATED}/`)).filter((path) => {
    const text = readFileSync(join(root, path), 'utf8');
    if (generatorOf(text) !== INGEST_GENERATOR) return false;
    const fromPackage = sourcesOf(text).some((s) => s.startsWith(PACKAGES) || s.startsWith(`${GENERATED}/`));
    return fromPackage && !accepted.has(path);
  });
}

/** Is there a `.git` (a folder, or the file a linked work tree has) here or in a folder above? */
function hasGitFolder(root) {
  for (let dir = resolve(root); ; dir = dirname(dir)) {
    if (existsSync(join(dir, '.git'))) return true;
    if (dirname(dir) === dir) return false;
  }
}

/** A path as one shell word, for a command the author may copy. */
const quoted = (path) => `'${path.replace(/'/g, `'\\''`)}'`;

/**
 * What changed in wiki/ since the last commit (staged, unstaged or new) that
 * /ingest may not change: [{ path, why, fix }]. `fix` puts back that one path
 * and nothing else: restored from the last commit if it is there, otherwise
 * removed from the index and the folder (staged) or from the folder
 * (untracked). `checked` is false when there is nothing to compare with, and
 * `why` says which of two it is: `not-a-repository` (no git work tree here: no
 * `.git` in this folder or above it, or git says it is not a work tree) or
 * `git-failed` (a work tree, but git did not answer: a damaged index, git
 * missing or failing), with git's own message in `message`. Only the first is
 * a reason to pass; tools/ingest-check.mjs turns the second red.
 */
export function borderChanges(root) {
  const git = (...args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const failed = (r) => ({ checked: false, why: 'git-failed', message: (r.error?.message ?? r.stderr ?? '').trim().split('\n')[0], violations: [] });
  const inside = git('rev-parse', '--is-inside-work-tree');
  if (inside.error) return hasGitFolder(root) ? failed(inside) : { checked: false, why: 'not-a-repository', violations: [] };
  if (inside.status !== 0) {
    return /not a git repository/i.test(inside.stderr) ? { checked: false, why: 'not-a-repository', violations: [] } : failed(inside);
  }
  if (inside.stdout.trim() !== 'true') return { checked: false, why: 'not-a-repository', violations: [] };
  const status = git('status', '--porcelain=v1', '-z', '--untracked-files=all', '--no-renames', '--', 'wiki');
  if (status.status !== 0 || status.error) return failed(status);
  const changed = status.stdout.split('\0').filter(Boolean).map((entry) => entry.slice(3));
  const fix = (path) => {
    if (git('cat-file', '-e', `HEAD:${path}`).status === 0) return `git restore --source=HEAD --staged --worktree -- ${quoted(path)}`;
    if (git('ls-files', '--error-unmatch', '--', path).status === 0) return `git rm --quiet -f -- ${quoted(path)}`;
    return `git clean -f -- ${quoted(path)}`;
  };
  const violations = [];
  for (const path of [...new Set(changed)].sort()) {
    if (path.startsWith(`${GENERATED}/`)) {
      violations.push({ path, why: `under ${GENERATED}/`, fix: fix(path) });
      continue;
    }
    // A link is never opened (it may point into raw/private/): a changed one
    // is refused as it is.
    if (isLink(root, path)) {
      violations.push({ path, why: 'a link: not read', fix: fix(path) });
      continue;
    }
    if (!isPage(path)) continue;
    const before = git('show', `HEAD:${path}`);
    const was = before.status === 0 ? generatorOf(before.stdout) : null;
    const now = isFile(root, path) ? generatorOf(readFileSync(join(root, path), 'utf8')) : null;
    const foreign = [was, now].find((g) => g !== null && g !== INGEST_GENERATOR);
    if (foreign) violations.push({ path, why: `generator: ${foreign}`, fix: fix(path) });
  }
  return { checked: true, violations };
}
