#!/usr/bin/env node
// Ingestion completeness. Three things, each by file name only, never contents:
//
// 1. Every file under raw/ is (a) cited by a wiki page's `sources:` frontmatter,
//    (b) listed in raw/MANIFEST.md, or (c) matched by raw/.ingestignore.
//    Anything else is un-ingested. "Listed" means a table cell that is exactly
//    the file's path (`raw/research/refs.bib`), or exactly a folder the author
//    brought, below its category and ending in a slash (`raw/code/project/`),
//    which lists the files under it. A name that merely occurs in the manifest
//    lists nothing: the same file name in another folder has its own row.
// 2. raw/inbox/ is empty. A file there is unsorted whatever MANIFEST.md says of
//    it, and raw/.ingestignore has no say over the inbox, whatever its lines:
//    the inbox is where material waits, so the check cannot be green while
//    something waits. Three things may stay: the placeholder (.dataimago-keep,
//    .gitkeep), build byproducts (the fixed rule in tools/ingest-classes.mjs:
//    a .log or .out only beside a .tex, .Rnw or .qmd of the same stem, or
//    left there when /ingest moved that source out of the same inbox folder:
//    the source's manifest Item cell says it was there, and the leftover has
//    a row of its own, `no: byproduct`, that the moving ingest wrote), and a
//    file whose MANIFEST.md row says it is at raw/inbox/… and `no: too large`.
//    A row saying `no: byproduct` excuses nothing the rule does not.
// 3. If the files of version 1.0 are recorded (raw/inventory/version-1.0-files.txt,
//    written by /ingest), raw/manuscript/ holds exactly those files. The lock
//    itself (LOCKED.md at the top of the folder), .gitkeep and build byproducts
//    (isVersionOneFile in tools/ingest-classes.mjs) are not counted, present or gone,
//    and raw/.ingestignore has no say here: the author's list cannot hide a
//    file in the locked folder.
// 4. /ingest kept to its side of wiki/ (tools/ingest-border.mjs): since the
//    last commit nothing changed under wiki/generated/ (dataimago::ai()'s
//    pages), no page whose `generator:` is not /ingest's own was changed, and
//    every page /ingest wrote from the author's R package or the generator's
//    pages is one the author accepted (raw/inventory/package-proposals.md).
//    The first two need git; outside a repository the check says so and
//    passes, and inside one where git does not answer it says the border could
//    not be checked and fails.
//
// Exit 1 on any of them, so the author (and CI, as a reminder) can see it.
import fs from 'node:fs';
import path from 'node:path';
import { VERSION_ONE_RECORD, isVersionOneFile, placeFor, sourceBeside } from './ingest-classes.mjs';
import { GENERATED, PROPOSALS, borderChanges, sourcesOf, unacceptedPages } from './ingest-border.mjs';

const root = process.cwd();
const rawDir = path.join(root, 'raw');
if (!fs.existsSync(rawDir)) { console.log('ingest-check: no raw/ — nothing to check'); process.exit(0); }

function globToRe(g) {
  let re = '';
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === '*') { if (g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; } else re += '[^/]*'; }
    else if (c === '?') re += '[^/]';
    else if ('.+^$()[]{}|\\'.includes(c)) re += '\\' + c;
    else re += c;
  }
  return new RegExp('^' + re + '$');
}
const ignore = fs.existsSync(path.join(rawDir, '.ingestignore'))
  ? fs.readFileSync(path.join(rawDir, '.ingestignore'), 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(globToRe)
  : [];
const ignored = (rel) => ignore.some(re => re.test(rel));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const allFiles = walk(rawDir).map(f => path.relative(rawDir, f).split(path.sep).join('/'));
const inInbox = (rel) => rel.startsWith('inbox/');
const manifest = fs.existsSync(path.join(rawDir, 'MANIFEST.md')) ? fs.readFileSync(path.join(rawDir, 'MANIFEST.md'), 'utf8') : '';
const manifestRows = manifest.split('\n').filter(l => l.trim().startsWith('|'));
// A table cell holding exactly this path, with or without backticks.
const cellsOf = (row) => row.split('|').map(cell => cell.trim().replace(/^`|`$/g, ''));
const hasCell = (row, value) => cellsOf(row).includes(value);
const cells = new Set(manifestRows.flatMap(cellsOf));
// Folders below a category (raw/<category>/<folder>/…), each ending in a slash.
const folderCells = [...cells].filter(c => /^raw\/[^/]+\/.+\/$/.test(c));
const listed = (rel) => cells.has('raw/' + rel) || folderCells.some(folder => ('raw/' + rel).startsWith(folder));
// A .log or .out is build output when its source (a .tex, .Rnw or .qmd of
// the same stem) is beside it. In the inbox it may also be one left there when
// /ingest moved its source out: the manifest's Item cell for that source is its
// old path there, raw/inbox/<folder>/<stem>.<ext>, and only that exact path
// pairs them. The source's row stays on every run, so it alone would excuse a
// log of the same stem the author drops in weeks later: the leftover also needs
// a row of its own (a cell exactly its path, and `no: byproduct`), which only
// the ingest that moved the source writes.
const besideInRaw = sourceBeside(allFiles);
const movedFromInbox = sourceBeside([...cells].filter((c) => c.startsWith('raw/inbox/')).map((c) => c.slice('raw/'.length)));
// A row with a cell exactly this file's path and a "Kept in git?" cell exactly `kept`.
const rowSays = (rel, kept) => manifestRows.some(row => hasCell(row, 'raw/' + rel) && hasCell(row, kept));
const leftBehind = (rel) => movedFromInbox(rel) && rowSays(rel, 'no: byproduct');
const hasSource = (rel) => besideInRaw(rel) || (inInbox(rel) && leftBehind(rel));
const byproduct = (rel) => placeFor(rel, {}, hasSource)?.class === 'byproduct';
const placeholder = (rel) => ['.dataimago-keep', '.gitkeep'].includes(path.basename(rel));
// The ignore list decides for every folder but the inbox. In the inbox only
// the placeholder and build byproducts are skipped, by rules the author's
// list cannot widen: repositories made before this check looked at the inbox
// carry `inbox/**`, and no line, that one or any other, may hide it. Build
// byproducts are skipped everywhere by the same rule, so a .log beside its
// source needs no ignore line and a Stata log with none is counted.
const rawFiles = allFiles.filter(rel => inInbox(rel) ? !placeholder(rel) && !byproduct(rel) : !ignored(rel) && !byproduct(rel));

const cited = new Set();
const wikiDir = path.join(root, 'wiki');
if (fs.existsSync(wikiDir)) {
  // A link is never opened: it may point into raw/private/.
  for (const f of walk(wikiDir).filter(f => /\.(md|qmd)$/.test(f) && !fs.lstatSync(f).isSymbolicLink())) {
    for (const v of sourcesOf(fs.readFileSync(f, 'utf8'))) if (v.startsWith('raw/')) cited.add(v.slice(4));
  }
}
// Only a file too large for git may stay by its row alone: a byproduct stays by
// the rule above (for a leftover whose source was moved out, its own row is part
// of that rule), and a row calling some other file a byproduct excuses nothing.
const leftOnPurpose = (rel) => rowSays(rel, 'no: too large');

const unsorted = rawFiles.filter(rel => inInbox(rel) && !leftOnPurpose(rel));
const missing = rawFiles.filter(rel => !inInbox(rel) && !cited.has(rel) && !listed(rel));

// Version 1.0: once its files are recorded, the folder holds those and no others.
const recordPath = path.join(rawDir, ...VERSION_ONE_RECORD.split('/'));
const state = { locked: fs.existsSync(path.join(rawDir, 'manuscript', 'LOCKED.md')), recorded: fs.existsSync(recordPath) };
const added = [];
const gone = [];
const present = allFiles.filter(rel => rel.startsWith('manuscript/')).map(rel => rel.slice('manuscript/'.length));
let listsVersionOne = false;
let recorded = new Set();
if (state.recorded) recorded = new Set(fs.readFileSync(recordPath, 'utf8').split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#')));
// A .log or .out in the locked folder is build output beside its source, on disk or listed.
const manuscriptSource = sourceBeside([...present, ...recorded]);
const isVersionOne = (f) => isVersionOneFile(f, manuscriptSource);
if (state.recorded) {
  listsVersionOne = [...recorded].some(isVersionOne);
  // Paths below raw/manuscript/. What is not a file of version 1.0 (the lock,
  // .gitkeep, build byproducts: isVersionOneFile) is not counted either way.
  for (const f of present) if (!recorded.has(f) && isVersionOne(f)) added.push(f);
  // A listed file is missing only if it is not on disk. A byproduct an older
  // list names is no part of version 1.0, so cleaning it away is not a loss.
  for (const f of recorded) if (!present.includes(f) && isVersionOne(f)) gone.push(f);
}
// Locked, and neither the folder nor the list has a file of a dissertation:
// version 1.0 has not arrived. Not a failure (a dissertation that stays in a
// referenced repository looks the same from here), but /ingest and
// /import-manuscript decide by this line.
const notArrived = state.locked && !present.some(isVersionOne) && !listsVersionOne;

// The count: every file that is counted, less every file something is wrong
// with. A file added to the locked folder and a version 1.0 file that is gone
// both count against it, so the first line is never N/N while the check is red.
const counted = new Set([...rawFiles.filter(rel => !(inInbox(rel) && leftOnPurpose(rel))), ...added.map(f => 'manuscript/' + f), ...gone.map(f => 'manuscript/' + f)]);
const wrong = new Set([...missing, ...unsorted, ...added.map(f => 'manuscript/' + f), ...gone.map(f => 'manuscript/' + f)]);
console.log(`ingest-check: ${counted.size - wrong.size}/${counted.size} raw/ files ingested (cited by a wiki page or listed in MANIFEST.md)`);
if (unsorted.length) {
  console.log('unsorted in raw/inbox/ (run /ingest; where each goes by its name, before /ingest has looked inside):');
  const width = Math.max(...unsorted.map(rel => rel.length));
  for (const rel of unsorted) {
    const place = placeFor(rel.slice('inbox/'.length), state);
    const where = !place ? 'its name does not say: /ingest reads it, or asks you'
      : place.otherwise ? `${place.to} if your finished dissertation uses it, otherwise ${place.otherwise} (${place.what})`
      : place.to ? `${place.to} (${place.what})`
      : `stays, left out of git (${place.what})`;
    console.log(`  raw/${rel.padEnd(width)}  → ${where}`);
  }
}
if (missing.length) { console.log('un-ingested:'); for (const m of missing) console.log('  raw/' + m); }
if (added.length) {
  console.log(`in raw/manuscript/ but not among the files of version 1.0 (raw/${VERSION_ONE_RECORD}): added after version 1.0 was recorded. /ingest proposes a folder for each and moves it only after your yes:`);
  const recordedState = { locked: true, recorded: true };
  const width = Math.max(...added.map(f => f.length));
  for (const f of added) {
    const place = placeFor(f, recordedState);
    console.log(`  raw/manuscript/${f.padEnd(width)}  → ${place?.to ? `${place.to} (${place.what})` : 'its name does not say: /ingest reads it, or asks you'}`);
  }
}
if (gone.length) {
  console.log(`missing from raw/manuscript/, though raw/${VERSION_ONE_RECORD} lists them as version 1.0 (/ingest asks you before anything is restored):`);
  for (const f of gone) console.log('  raw/manuscript/' + f);
}
if (notArrived) {
  console.log("raw/manuscript/ is locked and no file of a dissertation is in it yet (LOCKED.md, .gitkeep, build byproducts and .log or .out files are not counted). Unless the dissertation stays in a referenced repository, version 1.0 has not arrived: put the dissertation's files in raw/inbox/ and run /ingest.");
}
// 4. The border in wiki/.
const border = borderChanges(root);
const unaccepted = unacceptedPages(root);
const copy = (name) => fs.readFileSync(path.join(root, 'src', 'copy', name), 'utf8').trim();
if (border.why === 'not-a-repository') console.log(copy('ingest-border-not-a-repository.txt'));
if (border.why === 'git-failed') {
  console.log(copy('ingest-border-not-checked.txt'));
  if (border.message) console.log(`  git: ${border.message}`);
}
if (border.violations.length) {
  console.log(`changed where /ingest never writes since the last commit (${GENERATED}/ is dataimago::ai()'s, and a page whose generator: is not /ingest's own is not /ingest's to edit).`);
  console.log(`If dataimago::ai() or you made a change, it stands: commit it yourself. If /ingest made it, the command under each path puts back that one path and touches nothing else. These commands are for you, the author, to run: /ingest does not run them.`);
  for (const v of border.violations) console.log(`  ${v.path} (${v.why})\n    put back: ${v.fix}`);
}
if (unaccepted.length) {
  console.log(`written by /ingest from your R package or the generator's pages without your yes (no row of ${PROPOSALS} with this page and the status accepted):`);
  for (const p of unaccepted) console.log('  ' + p);
}
if (unsorted.length || missing.length || added.length || gone.length || border.why === 'git-failed' || border.violations.length || unaccepted.length) process.exit(1);
