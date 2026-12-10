// Run: npm test. What /ingest does with an author's material, as far as a test
// can show it: the by-name rules (tools/ingest-classes.mjs), the completeness
// check (tools/ingest-check.mjs, `npm run ingest:check`) and the words that must
// agree with them (the skill's table, raw/README.md, raw/MANIFEST.md, README.md).
// Each case builds a throwaway repository in the system temp folder. Every file
// in it is invented for the test: no real manuscript text, no real data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BY_NAME, VERSION_ONE_RECORD, isVersionOneFile, placeFor } from './ingest-classes.mjs';
import { PRISTINE } from './ingest.fixtures.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');

// The synthetic inbox of the acceptance: a Markdown draft, a Stata do-file and
// a bibliography that arrives after version 1.0 was recorded.
const INBOX = {
  'prospectus-draft.md': '# A synthetic prospectus\n\nInvented text for a test.\n',
  'analysis.do': '* invented Stata do-file\nsummarize outcome\n',
  'extra-refs.bib': '@misc{synthetic2026, title = {An invented entry}, year = {2026}}\n',
};
// A finished dissertation already in place: the locked version 1.0 folder.
const VERSION_ONE = {
  'LOCKED.md': 'locked as v1.0\n',
  'thesis.tex': '\\documentclass{book}\n% invented source\n',
  'refs.bib': '@misc{first2025, title = {An invented v1.0 entry}, year = {2025}}\n',
};

/**
 * A throwaway repository: the template's check, its messages, the pristine raw/
 * files (tools/ingest.fixtures.mjs, never this repository's own, which /ingest
 * and the author change), plus `files`.
 */
function repo(files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ingest-check-'));
  const copies = readdirSync(join(REPO, 'src', 'copy')).map((n) => `src/copy/${n}`);
  for (const f of ['tools/ingest-check.mjs', 'tools/ingest-classes.mjs', 'tools/ingest-border.mjs', ...copies]) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    cpSync(join(REPO, f), join(root, f));
  }
  for (const [rel, text] of Object.entries({ ...PRISTINE, ...files })) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
  return root;
}
/** `npm run ingest:check` in `root`: the exit status and what it printed. */
function check(root) {
  const r = spawnSync(process.execPath, ['tools/ingest-check.mjs'], { cwd: root, encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
}
/** Every file under `dir` with a hash of its bytes, sorted by path. */
function snapshot(dir) {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  return walk(dir).sort().map((f) => [f.slice(dir.length + 1), createHash('sha256').update(readFileSync(f)).digest('hex')]);
}
const prefixed = (prefix, files) => Object.fromEntries(Object.entries(files).map(([k, v]) => [prefix + k, v]));
const lockedRepo = (extra = {}) => repo({
  ...prefixed('raw/manuscript/', VERSION_ONE),
  [`raw/${VERSION_ONE_RECORD}`]: '# the files of version 1.0\nthesis.tex\nrefs.bib\n',
  'raw/MANIFEST.md': 'Status: ingested\n\n| Item | Classified as | Now at | Kept in git? | Why |\n|---|---|---|---|---|\n| thesis.tex | manuscript | raw/manuscript/thesis.tex | yes | v1.0 source |\n| refs.bib | manuscript | raw/manuscript/refs.bib | yes | v1.0 bibliography |\n',
  ...extra,
});
/** Append one manifest row per moved file, as /ingest's step 1 does. */
function listInManifest(root, rows) {
  const p = join(root, 'raw', 'MANIFEST.md');
  writeFileSync(p, readFileSync(p, 'utf8') + rows.map(([item, cls, at]) => `| ${item} | ${cls} | ${at} | yes | sorted |\n`).join(''));
}

// ── The by-name rules ──────────────────────────────────────────────────────

test('a Markdown draft, a do-file and a late .bib each have a stated place, none of them the locked folder', () => {
  const afterVersionOne = { locked: true, recorded: true };
  assert.equal(placeFor('prospectus-draft.md', afterVersionOne).to, 'raw/drafts/');
  assert.equal(placeFor('analysis.do', afterVersionOne).to, 'raw/code/');
  assert.equal(placeFor('extra-refs.bib', afterVersionOne).to, 'raw/research/');
  for (const name of Object.keys(INBOX)) assert.notEqual(placeFor(name, afterVersionOne).to, 'raw/manuscript/', name);
});

test('an author still writing: their drafts go to raw/drafts/, a .bib to raw/research/, never raw/manuscript/', () => {
  const inProgress = { locked: false, recorded: false };
  for (const name of ['ch1-intro-draft.md', 'notes.txt', 'chapter-2.tex', 'chapter-3.qmd', 'prospectus v3.docx', 'methods.Rnw']) {
    assert.deepEqual([placeFor(name, inProgress).class, placeFor(name, inProgress).to], ['drafts', 'raw/drafts/'], name);
  }
  assert.equal(placeFor('zotero-export.bib', inProgress).to, 'raw/research/');
  assert.equal(placeFor('university.cls', inProgress).to, 'raw/thesis-formatting/');
});

test('a finished dissertation not yet recorded: its sources, .bib and class go to raw/manuscript/', () => {
  const open = { locked: true, recorded: false };
  for (const name of ['thesis.tex', 'thesis.Rnw', 'thesis.docx', 'refs.bib', 'university.cls', 'macros.sty']) {
    assert.equal(placeFor(name, open).to, 'raw/manuscript/', name);
  }
  // notes are not the dissertation, whatever the state
  assert.equal(placeFor('reading-notes.md', open).to, 'raw/drafts/');
  assert.equal(placeFor('reading-notes.md', open).otherwise, undefined);
});

test('while a dissertation is brought in, a name alone never settles that a file is part of it', () => {
  const open = { locked: true, recorded: false };
  const closed = { locked: true, recorded: true };
  for (const name of ['later-paper.tex', 'prospectus.docx', 'spare.bib', 'journal.cls']) {
    const place = placeFor(name, open);
    assert.equal(place.to, 'raw/manuscript/', name);
    // where it goes if the dissertation does not use it: its place once version 1.0 is recorded
    assert.equal(place.otherwise, placeFor(name, closed).to, name);
    assert.notEqual(place.otherwise, 'raw/manuscript/', name);
  }
});

test('once version 1.0 is recorded, nothing is placed in raw/manuscript/ by its name', () => {
  const closed = { locked: true, recorded: true };
  for (const rule of BY_NAME) {
    for (const name of [...(rule.extensions ?? []).map((e) => 'x' + e), ...(rule.names ?? [])]) {
      assert.notEqual(placeFor(name, closed, () => true).to, 'raw/manuscript/', name);
    }
  }
});

test('Stata, SAS and SPSS code is code, as their data files are data', () => {
  for (const name of ['clean.do', 'helpers.ado', 'model.sas', 'tables.sps', 'fit.R', 'Makefile']) {
    assert.equal(placeFor(name, {}).to, 'raw/code/', name);
  }
  for (const name of ['survey.dta', 'survey.sav', 'survey.sas7bdat', 'survey.csv']) {
    assert.equal(placeFor(name, {}).to, 'raw/data/', name);
  }
});

test('build byproducts are excluded, and a name that decides nothing says so', () => {
  assert.deepEqual([placeFor('thesis.aux', {}).class, placeFor('thesis.aux', {}).to], ['byproduct', null]);
  assert.equal(placeFor('sub/.DS_Store', {}).class, 'byproduct');
  assert.equal(placeFor('_site/index.html', {}).class, 'byproduct');
  assert.equal(placeFor('a-paper.pdf', {}), null);
});

// ── The words agree with the rules ─────────────────────────────────────────

/** The step-1 table of the ingest skill: class → its row's text. */
function skillTable() {
  const rows = new Map();
  for (const line of read('.claude/skills/ingest/SKILL.md').split('\n')) {
    const m = line.match(/^\| `([a-z-]+)` \|(.*)\|\s*$/);
    if (m) rows.set(m[1], m[2]);
  }
  return rows;
}

test("the skill's classification table names every by-name rule, in the row of each class it can give", () => {
  const rows = skillTable();
  for (const rule of BY_NAME) {
    for (const cls of rule.rows) {
      const row = rows.get(cls);
      assert.ok(row, `the skill's table has no \`${cls}\` row`);
      for (const token of [...(rule.extensions ?? []), ...(rule.names ?? []), ...(rule.folders ?? []).map((f) => f + '/')]) {
        assert.ok(row.includes('`' + token + '`'), `the \`${cls}\` row does not name ${token}`);
      }
    }
    for (const to of [rule.to, rule.toBeforeRecord].filter(Boolean)) {
      assert.ok([...rows.values()].some((row) => row.includes('`' + to + '`')), `no row of the skill's table goes to ${to}`);
    }
  }
  // and the other way: an extension or dot-name a row gives is in a rule that names that row
  for (const cls of new Set(BY_NAME.flatMap((r) => r.rows))) {
    const known = new Set(BY_NAME.filter((r) => r.rows.includes(cls)).flatMap((r) => [...(r.extensions ?? []), ...(r.names ?? [])]));
    for (const [, token] of rows.get(cls).matchAll(/`(\.[A-Za-z0-9.]+)`/g)) {
      assert.ok(known.has(token), `the \`${cls}\` row names ${token}, which no by-name rule for that row has`);
    }
  }
});

test('a .json file is data by its name, as the table says', () => {
  assert.equal(placeFor('results.json', {}).to, 'raw/data/');
});

test('every folder a rule files into ships with the template and is described to the author', () => {
  const folders = new Set(BY_NAME.flatMap((r) => [r.to, r.toBeforeRecord]).filter(Boolean));
  assert.ok(folders.has('raw/drafts/'));
  for (const folder of folders) {
    const name = folder.slice('raw/'.length, -1);
    assert.ok(existsSync(join(REPO, folder, '.gitkeep')), `${folder}.gitkeep`);
    assert.ok(read('raw/README.md').includes('| `' + name + '/` |'), `raw/README.md has no row for ${name}/`);
    assert.ok(read('KNOWLEDGE.md').includes(`  ${name}/`), `KNOWLEDGE.md's layout has no ${name}/`);
    assert.ok(read('AGENTS.md').includes('`' + name + '/`'), `AGENTS.md does not name ${name}/`);
    assert.ok(read('REUSE.toml').includes(`"${folder}.gitkeep"`), `REUSE.toml does not list ${folder}.gitkeep`);
  }
  for (const cls of new Set(BY_NAME.map((r) => r.class))) {
    assert.ok(PRISTINE['raw/MANIFEST.md'].includes('`' + cls + '`'), `raw/MANIFEST.md's categories lack ${cls}`);
  }
});

test('the files the skills are told to use exist, and the check is what package.json runs', () => {
  assert.equal(JSON.parse(read('package.json')).scripts['ingest:check'], 'node tools/ingest-check.mjs');
  for (const skill of ['ingest', 'import-manuscript']) {
    assert.ok(read(`.claude/skills/${skill}/SKILL.md`).includes(`raw/${VERSION_ONE_RECORD}`), `${skill} does not name the version 1.0 record`);
  }
  assert.ok(read('AGENTS.md').includes(`raw/${VERSION_ONE_RECORD}`));
  for (const f of ['tools/ingest-classes.mjs', 'tools/ingest-check.test.mjs']) {
    assert.ok(read('REUSE.toml').includes(`"${f}"`), `REUSE.toml does not list ${f}`);
  }
});

test('the inbox is not on the ignore list', () => {
  const lines = PRISTINE['raw/.ingestignore'].split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  assert.ok(!lines.some((l) => l.startsWith('inbox/')), 'raw/.ingestignore still skips the inbox');
});

test('the README says how references reach the thesis', () => {
  const readme = read('README.md');
  const at = readme.indexOf('## Your references');
  assert.ok(at > 0, 'README.md has no "Your references" section');
  const section = readme.slice(at, readme.indexOf('\n## ', at + 1));
  for (const needle of ['references.bib', 'raw/research/', 'raw/manuscript/', 'raw/inbox/', 'placeholder', '[@', 'add my references to the thesis']) {
    assert.ok(section.includes(needle), `"Your references" does not mention ${needle}`);
  }
  // the same request is one the assistant is told how to answer
  assert.ok(read('AGENTS.md').includes('"Add my references to the thesis"'));
  assert.ok(read('AGENTS.md').includes('references.bib'));
});

// ── The check ──────────────────────────────────────────────────────────────

test('the template as shipped is green', () => {
  const root = repo();
  try {
    const { status, out } = check(root);
    assert.equal(status, 0, out);
    assert.match(out, /ingest-check: 0\/0 raw\/ files ingested/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the check is red while anything in the inbox is unsorted, and says where each file goes by its name', () => {
  const root = lockedRepo(prefixed('raw/inbox/', INBOX));
  try {
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /ingest-check: 2\/5 raw\/ files ingested/);
    assert.match(out, /raw\/inbox\/prospectus-draft\.md\s+→ raw\/drafts\//);
    assert.match(out, /raw\/inbox\/analysis\.do\s+→ raw\/code\//);
    assert.match(out, /raw\/inbox\/extra-refs\.bib\s+→ raw\/research\//);
    assert.doesNotMatch(out, /→ raw\/manuscript\//);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a manifest row does not make an unsorted inbox file green', () => {
  const root = lockedRepo(prefixed('raw/inbox/', INBOX));
  try {
    listInManifest(root, Object.keys(INBOX).map((name) => [name, 'unknown', `raw/inbox/${name}`]));
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    for (const name of Object.keys(INBOX)) assert.ok(out.includes(`raw/inbox/${name}`), name);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('an ignore line for the inbox in an older repository does not hide it', () => {
  const root = lockedRepo(prefixed('raw/inbox/', INBOX));
  try {
    writeFileSync(join(root, 'raw', '.ingestignore'), PRISTINE['raw/.ingestignore'] + 'inbox/**\n');
    assert.equal(check(root).status, 1);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('one file left is still red; sorted by the rules the check is green and the locked folder is unchanged', () => {
  const root = lockedRepo(prefixed('raw/inbox/', INBOX));
  try {
    const locked = join(root, 'raw', 'manuscript');
    const before = snapshot(locked);
    const names = Object.keys(INBOX);
    // what /ingest's step 1 does with each file: move it to its place, add its row
    const sort = (name) => {
      const { class: cls, to } = placeFor(name, { locked: true, recorded: true });
      mkdirSync(join(root, to), { recursive: true });
      renameSync(join(root, 'raw', 'inbox', name), join(root, to, name));
      listInManifest(root, [[name, cls, to + name]]);
    };
    names.slice(0, -1).forEach(sort);
    const partly = check(root);
    assert.equal(partly.status, 1, partly.out);
    assert.ok(partly.out.includes(`raw/inbox/${names.at(-1)}`));
    sort(names.at(-1));
    const done = check(root);
    assert.equal(done.status, 0, done.out);
    assert.match(done.out, /ingest-check: 5\/5 raw\/ files ingested/);
    assert.deepEqual(snapshot(locked), before);
    assert.deepEqual(readdirSync(join(root, 'raw', 'inbox')), ['.dataimago-keep']);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a file added to the locked folder after version 1.0 was recorded is red, by name', () => {
  const root = lockedRepo({ 'raw/manuscript/extra-refs.bib': INBOX['extra-refs.bib'] });
  try {
    listInManifest(root, [['extra-refs.bib', 'manuscript', 'raw/manuscript/extra-refs.bib']]);
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /ingest-check: 2\/3 raw\/ files ingested/);
    assert.match(out, /raw\/manuscript\/extra-refs\.bib\s+→ raw\/research\//);
    assert.match(out, /after version 1\.0 was recorded/);
    assert.match(out, /only after your yes/);
    assert.doesNotMatch(out, /raw\/manuscript\/refs\.bib/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a recorded version 1.0 file that is gone is red', () => {
  const root = lockedRepo();
  try {
    rmSync(join(root, 'raw', 'manuscript', 'refs.bib'));
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /ingest-check: 1\/2 raw\/ files ingested/);
    assert.match(out, /raw\/manuscript\/refs\.bib/);
    assert.match(out, /missing/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a build byproduct in the locked folder is neither an added file nor a missing one', () => {
  // an author who compiled their LaTeX in place: the leftovers are not version 1.0
  const root = lockedRepo({ 'raw/manuscript/thesis.aux': '', 'raw/manuscript/thesis.log': '', 'raw/manuscript/_site/index.html': '' });
  try {
    const clean = check(root);
    assert.equal(clean.status, 0, clean.out);
    // a record that lists one anyway (an earlier ingest wrote every file): on disk, so not missing
    const record = join(root, 'raw', ...VERSION_ONE_RECORD.split('/'));
    writeFileSync(record, readFileSync(record, 'utf8') + 'thesis.aux\n');
    const listedToo = check(root);
    assert.equal(listedToo.status, 0, listedToo.out);
    // and cleaned away afterwards (latexmk -c): a listed byproduct that is gone is not a missing file
    rmSync(join(root, 'raw', 'manuscript', 'thesis.aux'));
    const cleaned = check(root);
    assert.equal(cleaned.status, 0, cleaned.out);
    assert.match(cleaned.out, /ingest-check: 2\/2 raw\/ files ingested/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("the author's ignore list cannot hide a file added to the locked folder", () => {
  const root = lockedRepo({ 'raw/manuscript/extra-refs.bib': INBOX['extra-refs.bib'] });
  try {
    writeFileSync(join(root, 'raw', '.ingestignore'), PRISTINE['raw/.ingestignore'] + 'manuscript/**\n**/*.bib\n');
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /raw\/manuscript\/extra-refs\.bib/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the skill changes nothing in the locked folder without a yes, and records the same files the check compares', () => {
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  // the record leaves out what the check leaves out
  assert.ok(skill.includes('leaving out `LOCKED.md`, `.gitkeep`, build byproducts'), 'the record rule does not leave out byproducts');
  // no restore command is given to run on being told only
  assert.ok(!skill.includes('`git checkout -- raw/manuscript/<file>`), after telling'), 'a restore still runs without a yes');
  const at = skill.indexOf('A file it reports as missing');
  assert.ok(at > 0);
  const missing = skill.slice(at, at + 1200);
  for (const needle of ['only after a yes', 'meant to remove it', 'git rev-list -1 HEAD -- "raw/manuscript/<file>"', 'never had the file']) {
    assert.ok(missing.includes(needle), `the missing-file step does not say: ${needle}`);
  }
});

test('the words of round two: a yes before a chapter is made, a move that works on an untracked file, an import that stops', () => {
  const flat = (rel) => read(rel).replace(/\s+/g, ' ');
  const agents = flat('AGENTS.md');
  const chapter = agents.slice(agents.indexOf('"Start a chapter from my draft"'));
  const bullet = chapter.slice(0, chapter.indexOf('- **"Change citation style"**'));
  for (const needle of ['only after their yes', '`derivedFrom: raw/drafts/<file>`', '`version: "1.0"`', 'Do not commit']) {
    assert.ok(bullet.includes(needle), `"Start a chapter from my draft" does not say: ${needle}`);
  }
  assert.ok(!bullet.includes('mark the new chapter as written after version 1.0'));

  const ingest = flat('.claude/skills/ingest/SKILL.md');
  const added = ingest.slice(ingest.indexOf('A file it reports as added'), ingest.indexOf('A file it reports as missing'));
  for (const needle of ['only after a yes', '`git ls-files --error-unmatch "raw/manuscript/<file>"`', '`git mv`', 'plain `mv`', 'Do not commit', 'only when nothing is at the destination path', '`mv` and `git mv` alike', 'stop and ask the author', 'never replace']) {
    assert.ok(added.includes(needle), `the added-file step does not say: ${needle}`);
  }

  const imp = flat('.claude/skills/import-manuscript/SKILL.md');
  const pre = imp.slice(imp.indexOf('Preconditions:'), imp.indexOf('## 1.'));
  for (const needle of ['added to `raw/manuscript/`', 'or a listed file missing', 'until the author has settled', '`raw/thesis-formatting/`', 'wherever `/ingest` filed']) {
    assert.ok(pre.includes(needle), `import-manuscript's preconditions do not say: ${needle}`);
  }
});

test('no ignore line of any shape hides the inbox, and only the top LOCKED.md is the lock', () => {
  for (const line of ['**', '**/inbox/**', '*/**', '**/*.md\n**/*.do\n**/*.bib']) {
    const root = lockedRepo(prefixed('raw/inbox/', INBOX));
    try {
      writeFileSync(join(root, 'raw', '.ingestignore'), PRISTINE['raw/.ingestignore'] + line + '\n');
      const { status, out } = check(root);
      assert.equal(status, 1, `${line}: ${out}`);
      for (const name of Object.keys(INBOX)) assert.ok(out.includes(`raw/inbox/${name}`), `${line}: ${name}`);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
  const root = lockedRepo({ 'raw/manuscript/later/LOCKED.md': 'invented, added later\n' });
  try {
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /raw\/manuscript\/later\/LOCKED\.md/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('round four: every command names one quoted path and changes only the work tree; every write is spelled out', () => {
  const flat = (rel) => read(rel).replace(/\s+/g, ' ');
  for (const doc of ['.claude/skills/ingest/SKILL.md', '.claude/skills/import-manuscript/SKILL.md', 'AGENTS.md', 'KNOWLEDGE.md']) {
    const text = flat(doc);
    assert.ok(!/git checkout [^`]*raw\/manuscript/.test(text), `${doc} still restores with git checkout, which stages the file`);
    // a git command that takes a path under raw/manuscript/ quotes it
    for (const [cmd] of text.matchAll(/`git [^`]*raw\/manuscript\/<file>[^`]*`/g)) {
      assert.ok(/"[^"`]*raw\/manuscript\/<file>"/.test(cmd), `${doc}: unquoted path in ${cmd}`);
    }
  }
  const ingest = flat('.claude/skills/ingest/SKILL.md');
  for (const needle of [
    '`git restore --source=<commit> --worktree -- "raw/manuscript/<file>"`',
    'leaving out the same files', // the record an older repository gets
    '`no: waiting for your answer`', // the manifest row of a file left in the inbox
    '`# added <date>: <path> ("<their words>")`',
    '`# removed <date>: <path> ("<their words>")`',
    'stages the move and nothing else',
  ]) assert.ok(ingest.includes(needle), `the ingest skill does not say: ${needle}`);

  const agents = flat('AGENTS.md');
  const refs = agents.slice(agents.indexOf('"Add my references to the thesis"'), agents.indexOf('"Start a chapter from my draft"'));
  for (const needle of ['only the entries whose keys are not already in `references.bib`', 'keep, replace or rename', '`placeholder-2026`', 'no chapter cites `[@placeholder-2026]`', 'Do not commit']) {
    assert.ok(refs.includes(needle), `"Add my references to the thesis" does not say: ${needle}`);
  }
  assert.ok(!refs.includes('you never overwrite'));
  assert.ok(flat('README.md').includes('`placeholder-2026`'));
  assert.ok(flat('.claude/skills/import-manuscript/SKILL.md').includes('a key two of them share with different contents'));
});

test('before version 1.0 is recorded the locked folder may still be filled', () => {
  const root = repo({ ...prefixed('raw/manuscript/', VERSION_ONE), ...prefixed('raw/inbox/', { 'appendix.tex': '% invented\n' }) });
  try {
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /raw\/inbox\/appendix\.tex\s+→ raw\/manuscript\/ if your finished dissertation uses it, otherwise raw\/drafts\//);
    assert.doesNotMatch(out, /after version 1\.0 was recorded/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('byproducts and a file recorded as too large may stay in the inbox', () => {
  const root = lockedRepo(prefixed('raw/inbox/', { 'thesis.aux': '', '.DS_Store': '', 'sub/thesis.toc': '', 'scans.zip': 'invented' }));
  try {
    assert.equal(check(root).status, 1, 'the large file is not recorded yet');
    listInManifest(root, []);
    const p = join(root, 'raw', 'MANIFEST.md');
    writeFileSync(p, readFileSync(p, 'utf8') + '| scans.zip | unknown | raw/inbox/scans.zip | no: too large | 60 MB; Git LFS if you need it in the repository |\n');
    const { status, out } = check(root);
    assert.equal(status, 0, out);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a manifest row lists one file: the same name in another folder, or inside a longer name, is not listed', () => {
  // raw/manuscript/refs.bib and thesis.tex have rows; a later file of the same name does not
  const root = lockedRepo({ 'raw/research/refs.bib': INBOX['extra-refs.bib'], 'raw/drafts/thesis.tex': '% invented\n' });
  try {
    listInManifest(root, [['reading-notes.md', 'drafts', 'raw/drafts/reading-notes.md']]);
    writeFileSync(join(root, 'raw', 'drafts', 'reading-notes.md'), 'invented\n');
    writeFileSync(join(root, 'raw', 'drafts', 'notes.md'), 'invented\n');
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /un-ingested:/);
    for (const rel of ['raw/research/refs.bib', 'raw/drafts/thesis.tex', 'raw/drafts/notes.md']) assert.ok(out.includes('  ' + rel + '\n'), rel);
    assert.ok(!out.includes('  raw/drafts/reading-notes.md\n'));
    assert.match(out, /ingest-check: 3\/6 raw\/ files ingested/);
    // with its own row, in backticks or not, each is listed
    listInManifest(root, [['refs.bib', 'research', '`raw/research/refs.bib`'], ['thesis.tex', 'drafts', 'raw/drafts/thesis.tex'], ['notes.md', 'drafts', 'raw/drafts/notes.md']]);
    assert.equal(check(root).status, 0);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a manifest row for a folder the author brought lists the files under it, and a category is not such a folder', () => {
  const root = repo({ 'raw/code/project/clean.do': INBOX['analysis.do'], 'raw/code/project/sub/model.sas': '* invented\n', 'raw/code/loose.do': '* invented\n' });
  try {
    listInManifest(root, [['project/', 'code', 'raw/code/project/'], ['everything', 'code', 'raw/code/']]);
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.ok(out.includes('  raw/code/loose.do\n'));
    assert.ok(!out.includes('raw/code/project/'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the manuals name the restore of a missing version 1.0 file as a write the author allows', () => {
  for (const manual of ['AGENTS.md', 'KNOWLEDGE.md']) {
    const text = read(manual).replace(/\s+/g, ' ');
    for (const needle of ['puts back a version 1.0 file that is missing from `raw/manuscript/`', '`git restore --source=<commit> --worktree -- "raw/manuscript/<file>"`', 'as git has it', 'not a rewrite', 'never commit']) {
      assert.ok(text.includes(needle), `${manual} does not say: ${needle}`);
    }
  }
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  assert.ok(skill.includes('alone in its cell'), 'the skill does not say the manifest cell is the exact path');
});

test('a file in a category that no page cites and the manifest does not list is still un-ingested', () => {
  const root = repo({ 'raw/code/analysis.do': INBOX['analysis.do'] });
  try {
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /un-ingested:\n\s+raw\/code\/analysis\.do/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a lock with no dissertation behind it is not a loop: both skills send the author to the inbox, not to each other', () => {
  const flat = (rel) => read(rel).replace(/\s+/g, ' ');
  const NOT_ARRIVED = 'no file of a dissertation is in it yet';
  const lock = { 'raw/manuscript/LOCKED.md': VERSION_ONE['LOCKED.md'] };
  // What a repository holds as shipped, and after a build: neither is a dissertation.
  const shipped = { ...lock, 'raw/manuscript/.gitkeep': '' };
  const built = { ...shipped, 'raw/manuscript/thesis.aux': 'invented\n', 'raw/manuscript/_site/index.log': 'invented\n' };
  const headerOnly = { ...shipped, [`raw/${VERSION_ONE_RECORD}`]: '# The files of version 1.0, recorded by /ingest on 2026-11-30\n' };

  // One rule decides what is a file of version 1.0, and the check uses it.
  for (const f of ['LOCKED.md', '.gitkeep', 'figures/.gitkeep', 'thesis.aux', '_site/index.log']) assert.equal(isVersionOneFile(f), false, f);
  for (const f of ['thesis.tex', 'refs.bib', 'thesis.pdf', 'chapters/LOCKED.md']) assert.equal(isVersionOneFile(f), true, f);

  for (const [name, files] of Object.entries({ lock, shipped, built, headerOnly })) {
    const { status, out } = check(repo(files));
    assert.equal(status, 0, `${name}: ${out}`);
    assert.ok(out.includes(NOT_ARRIVED), `${name}: the check does not say version 1.0 has not arrived:\n${out}`);
    assert.ok(out.includes('raw/inbox/') && out.includes('/ingest'), `${name}: the check does not say what to do:\n${out}`);
  }
  // A dissertation in the folder, recorded or not, and a repository with no lock: no such line.
  assert.ok(!check(lockedRepo()).out.includes(NOT_ARRIVED));
  assert.ok(!check(repo({ ...shipped, 'raw/manuscript/thesis.tex': VERSION_ONE['thesis.tex'], 'raw/MANIFEST.md': '| thesis.tex | manuscript | raw/manuscript/thesis.tex | yes | v1.0 source |\n' })).out.includes(NOT_ARRIVED));
  assert.ok(!check(repo({ 'raw/manuscript/.gitkeep': '' })).out.includes(NOT_ARRIVED));

  // Both skills decide by the check's line, not by a list of their own.
  const imp = flat('.claude/skills/import-manuscript/SKILL.md');
  const pre = imp.slice(imp.indexOf('Preconditions:'), imp.indexOf('## 1.'));
  assert.ok(!pre.includes('only `LOCKED.md`') && !pre.includes('files besides `LOCKED.md`'), 'import-manuscript still decides by "only LOCKED.md"');
  const at = pre.indexOf(`prints \`${NOT_ARRIVED}\``);
  assert.ok(at > 0, 'import-manuscript does not decide by the line the check prints');
  const before = pre.slice(pre.indexOf('If that list is missing'), at);
  for (const needle of ['referenced repository', 'run `/ingest` first', 'it writes the list']) {
    assert.ok(before.includes(needle), `import-manuscript, a dissertation present and no list, does not say: ${needle}`);
  }
  const empty = pre.slice(at);
  for (const needle of ['version 1.0 has not arrived', 'whether or not the list exists', 'running `/ingest` now would change nothing', 'in `raw/inbox/`', 'then run `/ingest`', 'writes the list', 'derive no chapter', 'put nothing in `raw/manuscript/` yourself']) {
    assert.ok(empty.includes(needle), `import-manuscript, lock and no dissertation, does not say: ${needle}`);
  }

  const ingest = flat('.claude/skills/ingest/SKILL.md');
  const filled = ingest.slice(ingest.indexOf('**Being brought in.**'), ingest.indexOf('One case is different'));
  assert.ok(!filled.includes('besides `LOCKED.md`') && !filled.includes('holds only `LOCKED.md`'), '/ingest still decides by "only LOCKED.md"');
  for (const needle of [`prints \`${NOT_ARRIVED}\``, 'version 1.0 has not arrived: write no record', 'in `raw/inbox/`', 'runs `/ingest` again', '`/import-manuscript` is not the next step']) {
    assert.ok(filled.includes(needle), `/ingest, lock and no dissertation, does not say: ${needle}`);
  }
  const handOff = ingest.slice(ingest.indexOf('## 7. Hand-off'));
  for (const needle of ['`raw/inventory/version-1.0-files.txt` exists', `\`${NOT_ARRIVED}\``, 'version 1.0 has not arrived', 'in `raw/inbox/`', 'never `/import-manuscript`']) {
    assert.ok(handOff.includes(needle), `/ingest's hand-off does not say: ${needle}`);
  }
  // The manuals state the same gate: a lock alone does not start the import.
  const firstAct = flat('AGENTS.md').split('**Your first act in a fresh clone is `/ingest`.**')[1].split('**Skills work in any AI tool.**')[0];
  const bullet = flat('KNOWLEDGE.md').split('- **Import manuscript (`/import-manuscript`)**')[1].split('- **Query**')[0];
  for (const [name, text] of [['AGENTS.md', firstAct], ['KNOWLEDGE.md', bullet]]) {
    assert.ok(!/LOCKED\.md` exists, `\/import-manuscript` follows\./.test(text), `${name} still starts the import on the lock alone`);
    for (const needle of ['The lock alone is not enough', `\`${NOT_ARRIVED}\``, 'referenced repository', 'in `raw/inbox/`']) {
      assert.ok(text.includes(needle), `${name}, on when /import-manuscript follows, does not say: ${needle}`);
    }
  }
});

// ── wi-20261129-ingest-manuals-and-import-stop ─────────────────────────────

test('a .log or .out is a byproduct only beside a .tex, .Rnw or .qmd of the same stem: a Stata log alone is unsorted', () => {
  // by its name alone a .log decides nothing
  for (const name of ['analysis.log', 'thesis.log', 'thesis.out']) assert.equal(placeFor(name, {}), null, name);
  const root = lockedRepo(prefixed('raw/inbox/', { 'analysis.do': INBOX['analysis.do'], 'analysis.log': 'invented Stata log\n', 'model.out': 'invented SAS output\n' }));
  try {
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /raw\/inbox\/analysis\.log\s+→ its name does not say/);
    assert.match(out, /raw\/inbox\/model\.out\s+→ its name does not say/);
  } finally { rmSync(root, { recursive: true, force: true }); }
  // beside its source, in the inbox: a byproduct, whichever of the three the source is
  for (const source of ['thesis.tex', 'thesis.Rnw', 'thesis.qmd']) {
    const r = repo(prefixed('raw/inbox/', { [`sub/${source}`]: 'invented\n', 'sub/thesis.log': '', 'sub/thesis.out': '', 'other/thesis.log': '' }));
    try {
      const { out } = check(r);
      assert.match(out, new RegExp(`raw/inbox/sub/${source.replace('.', '\\.')}`), source);
      assert.doesNotMatch(out, /raw\/inbox\/sub\/thesis\.(log|out)/, source);
      // a log in another folder with no source beside it is not this one's
      assert.match(out, /raw\/inbox\/other\/thesis\.log/, source);
    } finally { rmSync(r, { recursive: true, force: true }); }
  }
});

test('once /ingest has moved the source out of the inbox, the .log it left beside it is still a byproduct', () => {
  const root = repo(prefixed('raw/inbox/', { 'thesis.tex': '% invented\n', 'thesis.log': '', 'thesis.aux': '' }));
  try {
    mkdirSync(join(root, 'raw', 'drafts'), { recursive: true });
    renameSync(join(root, 'raw', 'inbox', 'thesis.tex'), join(root, 'raw', 'drafts', 'thesis.tex'));
    // the manifest's Item cell says where the source was in the inbox: that pairs the log with it,
    // once the log has the row of its own the moving ingest writes
    listInManifest(root, [['raw/inbox/thesis.tex', 'drafts', 'raw/drafts/thesis.tex']]);
    assert.equal(check(root).status, 1, 'the source\'s row alone excuses no log');
    writeFileSync(join(root, 'raw', 'MANIFEST.md'), readFileSync(join(root, 'raw', 'MANIFEST.md'), 'utf8') + '| raw/inbox/thesis.log | byproduct | raw/inbox/thesis.log | no: byproduct | build output |\n');
    const { status, out } = check(root);
    assert.equal(status, 0, out);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('review round 1: a source of the same name elsewhere in raw/ does not make an inbox .log a byproduct', () => {
  // a locked dissertation's thesis.tex, and a draft's chapter1.tex, never moved from the inbox
  const root = lockedRepo({ 'raw/drafts/chapter1.tex': '% invented\n', ...prefixed('raw/inbox/', { 'thesis.log': 'invented Stata log\n', 'chapter1.out': 'invented\n' }) });
  try {
    listInManifest(root, [['chapter1.tex', 'drafts', 'raw/drafts/chapter1.tex']]);
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.ok(out.includes('raw/inbox/thesis.log'), out);
    assert.ok(out.includes('raw/inbox/chapter1.out'), out);
  } finally { rmSync(root, { recursive: true, force: true }); }
  // moved from beside it, but the manifest does not say it came from there: still unsorted
  const moved = repo(prefixed('raw/inbox/', { 'sub/thesis.tex': '% invented\n', 'sub/thesis.log': '' }));
  try {
    mkdirSync(join(moved, 'raw', 'drafts'), { recursive: true });
    renameSync(join(moved, 'raw', 'inbox', 'sub', 'thesis.tex'), join(moved, 'raw', 'drafts', 'thesis.tex'));
    listInManifest(moved, [['raw/inbox/thesis.tex', 'drafts', 'raw/drafts/thesis.tex']]);
    const own = '| raw/inbox/sub/thesis.log | byproduct | raw/inbox/sub/thesis.log | no: byproduct | build output |\n';
    writeFileSync(join(moved, 'raw', 'MANIFEST.md'), readFileSync(join(moved, 'raw', 'MANIFEST.md'), 'utf8') + own);
    assert.equal(check(moved).status, 1, 'a row for raw/inbox/thesis.tex does not pair raw/inbox/sub/thesis.log');
    listInManifest(moved, [['raw/inbox/sub/thesis.tex', 'drafts', 'raw/drafts/thesis.tex']]);
    assert.equal(check(moved).status, 0, check(moved).out);
  } finally { rmSync(moved, { recursive: true, force: true }); }
});

test('review round 1: a .log or .out the author keeps is counted by the check (git ignores a .log until the author adds it); a build log is not counted', () => {
  const root = repo({ 'raw/code/analysis.log': 'invented Stata log\n', 'raw/code/model.out': 'invented\n', 'raw/drafts/thesis.tex': '% invented\n', 'raw/drafts/thesis.log': '' });
  try {
    listInManifest(root, [['thesis.tex', 'drafts', 'raw/drafts/thesis.tex']]);
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /un-ingested:[\s\S]*raw\/code\/analysis\.log/);
    assert.match(out, /raw\/code\/model\.out/);
    assert.doesNotMatch(out, /raw\/drafts\/thesis\.log/);
    listInManifest(root, [['analysis.log', 'code', 'raw/code/analysis.log'], ['model.out', 'code', 'raw/code/model.out']]);
    assert.equal(check(root).status, 0, check(root).out);
  } finally { rmSync(root, { recursive: true, force: true }); }
  // review round 2: git still ignores every .log (generate.yml runs `git add .`, and a
  // log may hold paths and names); the author adds one they want kept, themselves
  const g = mkdtempSync(join(tmpdir(), 'ingest-gitignore-'));
  try {
    cpSync(join(REPO, '.gitignore'), join(g, '.gitignore'));
    spawnSync('git', ['init', '-q'], { cwd: g });
    const ignored = (rel) => spawnSync('git', ['check-ignore', '-q', rel], { cwd: g }).status === 0;
    for (const rel of ['raw/code/analysis.log', 'raw/manuscript/thesis.log', 'raw/inbox/analysis.log', 'npm-debug.log']) assert.equal(ignored(rel), true, rel);
  } finally { rmSync(g, { recursive: true, force: true }); }
  const ignoreLines = PRISTINE['raw/.ingestignore'].split('\n').map((l) => l.trim());
  assert.ok(!ignoreLines.includes('**/*.log') && !ignoreLines.includes('**/*.out'), 'raw/.ingestignore still hides every .log or .out');
});

test('review round 1: INBOX.md, the skill and the manifest say the same about a .log left behind', () => {
  const inbox = read('raw/INBOX.md').replace(/\s+/g, ' ');
  assert.ok(inbox.includes('or was moved out of that folder by `/ingest`'), 'INBOX.md does not state the moved-source case');
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  assert.ok(skill.includes('The Item cell of a file from the inbox is its path there, `raw/inbox/<its path>`'), 'the skill does not say how the manifest records where a file was');
});

test('a manifest row "no: byproduct" excuses nothing: only a byproduct by the rule, or a file too large, stays in the inbox', () => {
  const root = lockedRepo(prefixed('raw/inbox/', { 'chapter.docx': 'invented\n', 'stata.log': 'invented\n' }));
  try {
    const p = join(root, 'raw', 'MANIFEST.md');
    writeFileSync(p, readFileSync(p, 'utf8') + '| chapter.docx | byproduct | raw/inbox/chapter.docx | no: byproduct | build output |\n| stata.log | byproduct | raw/inbox/stata.log | no: byproduct | build output |\n');
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.ok(out.includes('raw/inbox/chapter.docx'), out);
    assert.ok(out.includes('raw/inbox/stata.log'), out);
  } finally { rmSync(root, { recursive: true, force: true }); }
  // and the skill says the same: a manifest row lets only a file too large stay
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  assert.ok(skill.includes('`.log` and `.out` only beside a file of the same stem ending .tex, .Rnw or .qmd'), 'the byproduct row does not say when a .log is one');
  assert.ok(read('raw/INBOX.md').replace(/\s+/g, ' ').includes('A `.log` or `.out` is a build leftover only when a `.tex`, `.Rnw` or `.qmd` of the same name is beside it'), 'INBOX.md does not say when a .log may stay');
});

test("the layout lines and CI's warning say what the check does: the inbox is not always emptied, and every red case is named", () => {
  const layout = read('KNOWLEDGE.md').split('\n').find((l) => l.trim().startsWith('inbox/'));
  assert.ok(layout, 'KNOWLEDGE.md has no inbox/ layout line');
  assert.doesNotMatch(layout, /empties it/);
  assert.match(layout, /waits here/);
  const row = read('raw/README.md').split('\n').find((l) => l.startsWith('| `inbox/` |'));
  assert.doesNotMatch(row, /empties it/);
  assert.match(row, /waits there/);
  const ci = read('.github/workflows/ci.yml');
  const warning = ci.split('\n').find((l) => l.includes('::warning'));
  assert.ok(warning, 'ci.yml has no warning');
  for (const needle of ['not in your knowledge base', 'unsorted in raw/inbox/', 'raw/manuscript/', 'version 1.0', 'wiki/', 'could not be checked']) {
    assert.ok(warning.includes(needle), `CI's warning does not name: ${needle}`);
  }
});

/** The numbered list of writes under raw/ in a manual, whitespace collapsed. */
function writesList(manual) {
  const text = read(manual);
  const at = text.indexOf('The skills make these writes under `raw/`');
  assert.ok(at > 0, `${manual} does not list the writes under raw/`);
  const end = text.indexOf('Beyond these, a skill creates or changes no other file under `raw/`.', at);
  assert.ok(end > at, `${manual}: the list does not end by saying there are no others`);
  return text.slice(at, end).replace(/\s+/g, ' ');
}

test('both manuals list every write the skills make under raw/, and when, in the same words', () => {
  const agents = writesList('AGENTS.md');
  assert.equal(writesList('KNOWLEDGE.md'), agents, 'AGENTS.md and KNOWLEDGE.md list the writes differently');
  for (const needle of [
    'moves each file it can place out of `raw/inbox/`', // the sort
    '`raw/MANIFEST.md`', '`raw/inventory/corpus-inventory.yaml`', '`raw/inventory/package-proposals.md`', '`raw/inventory/stand-alone/`', // its records
    'writes `raw/inventory/version-1.0-files.txt`', 'only after the author has seen the list and said yes', '`home: referenced`', // the record, and when
    'added to `raw/manuscript/` after version 1.0 was recorded out to the folder it belongs in', // a late file out
    'puts back a version 1.0 file that is missing from `raw/manuscript/`', // a missing file back
    'belonged to version 1.0 and was left out', '`# added <date>: <path> ("<their words>")`', // a left-out file in
    '`# removed <date>: <path> ("<their words>")`', // a removal recorded
    'appends one paragraph to `raw/manuscript/LOCKED.md`', // /import-manuscript
  ]) assert.ok(agents.includes(needle), `the list of writes does not say: ${needle}`);
});

test('an older repository gets its version 1.0 record only on the author\'s word', () => {
  const ingest = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  const older = ingest.slice(ingest.indexOf('One case is different'), ingest.indexOf('- **Recorded.**'));
  assert.doesNotMatch(older, /Write the record first, from what the folder holds now/);
  for (const needle of ['Show the author the list', 'write it only after their yes', 'Until they answer, write no record', 'sort the inbox as **recorded**']) {
    assert.ok(older.includes(needle), `the older-repository case does not say: ${needle}`);
  }
});

test('every manual that says nothing is added to version 1.0 names the one exception', () => {
  for (const manual of ['AGENTS.md', 'KNOWLEDGE.md', 'raw/README.md', 'README.md']) {
    const text = read(manual).replace(/\s+/g, ' ');
    assert.match(text, /left out of version 1\.0|belonged to version 1\.0 and was left out/, `${manual} does not name the left-out exception`);
  }
  const agents = read('AGENTS.md').replace(/\s+/g, ' ');
  const lock = agents.slice(agents.indexOf('- **If `raw/manuscript/LOCKED.md` exists, it governs.**'));
  assert.match(lock.slice(0, 1200), /none is added[^.]*except a file the author names as left out of version 1\.0/);
  assert.match(read('raw/README.md').replace(/\s+/g, ' '), /nothing is added to it[^|]*left out of version 1\.0/);
  assert.match(read('README.md').replace(/\s+/g, ' '), /nothing you bring later is added to them[^.]*left out of version 1\.0/);
});

test('a referenced repository is decided by the home: referenced line, never by reading LOCKED.md', () => {
  for (const doc of ['.claude/skills/ingest/SKILL.md', '.claude/skills/import-manuscript/SKILL.md', 'AGENTS.md', 'KNOWLEDGE.md']) {
    const text = read(doc).replace(/\s+/g, ' ');
    assert.doesNotMatch(text, /`LOCKED\.md` says the dissertation stays/, doc);
    assert.doesNotMatch(text, /nothing is referenced/, doc);
    assert.ok(text.includes('`home: referenced`'), `${doc} does not decide by the home: referenced line`);
  }
  const ingest = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  assert.doesNotMatch(ingest, /`source\.referencedRepo` set \(/);
});

test('/import-manuscript says /ingest would change nothing only when the inbox is empty', () => {
  const imp = read('.claude/skills/import-manuscript/SKILL.md').replace(/\s+/g, ' ');
  const pre = imp.slice(imp.indexOf('Preconditions:'), imp.indexOf('## 1.'));
  const waiting = pre.indexOf('The check also lists files unsorted in `raw/inbox/`');
  const empty = pre.indexOf('The inbox is empty');
  assert.ok(waiting > 0 && empty > waiting, 'the not-arrived case does not split on the inbox');
  assert.ok(pre.slice(waiting, empty).includes('run `/ingest`'), 'with the dissertation waiting in the inbox, it does not send the author to /ingest');
  assert.ok(!pre.slice(0, empty).includes('would change nothing'), '"would change nothing" is said before the inbox is known to be empty');
  assert.ok(pre.slice(empty).includes('would change nothing'));
});

test("the assistant's run: the skill leaves no choice open on the lock, dates, the manifest, the count and the hand-off", () => {
  const ingest = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  // step 5 keys on the lock, and says what to do when the spec has no manuscript status
  const step5 = ingest.slice(ingest.indexOf('## 5. Propose refinements'), ingest.indexOf('## 6.'));
  assert.doesNotMatch(step5, /If `thesis\.manuscript\.status` is `locked-v1`/);
  for (const needle of ['Only if `raw/manuscript/LOCKED.md` exists', 'no such field', 'The lock decides', 'still holding the template']) {
    assert.ok(step5.includes(needle), `step 5 does not say: ${needle}`);
  }
  // one form of date
  assert.ok(ingest.includes('Every `<date>` this skill writes is the day of the run as `YYYY-MM-DD`'), 'the skill does not fix the form of a date');
  // the manifest's top lines, a second run, and a file moved but not yet committed
  for (const needle of ['`Status: ingested`', '`Last ingest: <date>`', 'On a re-run, rewrite `raw/MANIFEST.md` whole', 'keep every row of an earlier run', 'rewrite the report whole', 'the history of runs is `wiki/log.md`', 'a file moved into a category that git tracks and not yet committed is `yes`']) {
    assert.ok(ingest.includes(needle), `the skill does not say: ${needle}`);
  }
  // the count is the check's own line, not npm's banner
  assert.doesNotMatch(ingest, /paste its first line/);
  assert.ok(ingest.includes('the line that begins `ingest-check:`'), 'the skill does not say which line is the count');
  // the hand-off names /import-manuscript only when there is a book folder to import into
  const handOff = ingest.slice(ingest.indexOf('## 7. Hand-off'));
  for (const needle of ['`node tools/book-home.mjs`', '`no book folder: …`', 'does not run', '`src/copy/book-home-not-run.txt`', '`git submodule update --init`']) {
    assert.ok(handOff.includes(needle), `the hand-off does not say: ${needle}`);
  }
});

test('the skill and AGENTS.md name every reason the check is red, the border and a git failure included', () => {
  const ingest = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  const step6 = ingest.slice(ingest.indexOf('End with `npm run ingest:check`'), ingest.indexOf('## 7.'));
  assert.doesNotMatch(step6, /red for three reasons/);
  for (const needle of ['red for four reasons', '**The border in `wiki/`**', '`put back:`', 'could not be checked']) {
    assert.ok(step6.includes(needle), `step 6 does not say: ${needle}`);
  }
  const row = read('AGENTS.md').split('\n').find((l) => l.startsWith('| `tools/ingest-check.mjs` |'));
  assert.ok(row.includes('could not be checked'), "AGENTS.md's row for the check does not say a git failure is red");
  // one form of date, and a work item's id is the one place it loses its dashes
  assert.doesNotMatch(ingest, /a status or a file name alike/);
  assert.ok(ingest.includes("a work item's id and file name (step 6) carry it without dashes"));
});

test('review round 2: "Kept in git?" is yes only where git will track the file, never for raw/private/ or a .log', () => {
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  assert.doesNotMatch(skill, /a file moved into a category and not yet committed is `yes`/);
  for (const needle of [
    'a file moved into a category that git tracks and not yet committed is `yes`',
    'A file moved to `raw/private/` is `no: private`, and the report never asks the author to commit it',
    '`no: git ignores .log files`',
    '`git add -f -- "raw/<category>/<file>.log"`',
  ]) assert.ok(skill.includes(needle), `the skill does not say: ${needle}`);
  assert.doesNotMatch(skill, /git does not ignore a `\.log` under a category folder/);
});

test("overseer's run: an author's log has a place, the manifest's top agrees with the shipped file, one log order, step 1 by the check, the containment form", () => {
  const skill = read('.claude/skills/ingest/SKILL.md');
  const flat = skill.replace(/\s+/g, ' ');
  // (2) an author's own .log or .out: where it goes
  const row = skill.split('\n').find((l) => l.startsWith('| `byproduct` |'));
  assert.doesNotMatch(row, /goes by the rows above or is `unknown`/);
  assert.ok(row.includes('to `raw/code/`, beside it') && row.includes('ask the author'), 'the byproduct row does not say where an author\'s log goes');
  // (3) the skill names the shipped file's own lines
  const shipped = PRISTINE['raw/MANIFEST.md'];
  assert.ok(shipped.startsWith('# raw/ manifest\n'), 'the shipped manifest does not open with its heading');
  assert.ok(shipped.includes('\nStatus: no ingest yet.\n'));
  for (const needle of ['`# raw/ manifest`', '`Status: no ingest yet.`', '`Status: ingested`', '`Last ingest: <date>`']) {
    assert.ok(flat.includes(needle), `the skill does not name the manifest line ${needle}`);
  }
  assert.doesNotMatch(flat, /The top of the file is two lines/);
  assert.doesNotMatch(flat, /its `Status:` is not `no ingest yet`\)/);
  // (4) one order for wiki/log.md, in the same words
  const ORDER = 'newest first: each entry is added at the top, and no entry is ever changed or removed';
  for (const doc of ['KNOWLEDGE.md', '.claude/skills/ingest/SKILL.md', '.claude/skills/import-manuscript/SKILL.md']) {
    const text = read(doc).replace(/\s+/g, ' ');
    assert.ok(text.includes(ORDER), `${doc} does not state the order of wiki/log.md`);
    assert.doesNotMatch(text, /append(ed)? (to |a )?`?(wiki\/)?log\.md|log\.md` is only ever appended|appended, never replaced/, `${doc} still appends to log.md`);
  }
  // (5) step 1 runs in full when the check lists files unsorted, not when any file is there
  const step0 = flat.slice(flat.indexOf('## 0. Orient'), flat.indexOf('## 1. Classify'));
  assert.doesNotMatch(step0, /has anything besides its `\.dataimago-keep` placeholder\? Then/);
  assert.ok(step0.includes('`npm run ingest:check` lists files unsorted in `raw/inbox/`? Then step 1 applies in full'), 'step 0 does not decide by the check');
  // (6) the containment record's form
  for (const needle of ['kind: ContentManifest', 'containment:', '- raw/private/<file>']) {
    assert.ok(skill.includes(needle), `the skill does not give the containment form: ${needle}`);
  }
});

test('review round 3: a .log or .out never counts as a version 1.0 file, with or without its source beside it', () => {
  for (const f of ['thesis.log', 'analysis.out', 'missfont.log', 'sub/thesis.log']) {
    assert.equal(isVersionOneFile(f), false, f);
    assert.equal(isVersionOneFile(f, () => true), false, `${f}, its source beside it`);
  }
  assert.equal(isVersionOneFile('thesis.tex'), true);
  // a locked folder holding only a log: version 1.0 has not arrived
  for (const only of ['thesis.log', 'analysis.out']) {
    const root = repo({ 'raw/manuscript/LOCKED.md': VERSION_ONE['LOCKED.md'], [`raw/manuscript/${only}`]: 'invented\n' });
    try {
      const { out } = check(root);
      assert.ok(out.includes('no file of a dissertation is in it yet'), `${only}: ${out}`);
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
  // a real source beside its log: the source counts, the log does not
  const root = repo({ 'raw/manuscript/LOCKED.md': VERSION_ONE['LOCKED.md'], 'raw/manuscript/thesis.tex': VERSION_ONE['thesis.tex'], 'raw/manuscript/thesis.log': '' });
  try {
    assert.doesNotMatch(check(root).out, /no file of a dissertation is in it yet/);
    // the record lists the source alone, and the check agrees with it
    mkdirSync(join(root, 'raw', 'inventory'), { recursive: true });
    writeFileSync(join(root, 'raw', ...VERSION_ONE_RECORD.split('/')), '# The files of version 1.0, recorded by /ingest on 2026-12-03\nthesis.tex\n');
    listInManifest(root, [['raw/inbox/thesis.tex', 'manuscript', 'raw/manuscript/thesis.tex']]);
    const { status, out } = check(root);
    assert.equal(status, 0, out);
    assert.doesNotMatch(out, /raw\/manuscript\/thesis\.log/);
  } finally { rmSync(root, { recursive: true, force: true }); }
  // a lone log left in the locked folder after the record is not "added to version 1.0"
  const later = lockedRepo({ 'raw/manuscript/analysis.log': 'invented\n' });
  try { assert.doesNotMatch(check(later).out, /added after version 1\.0 was recorded/); } finally { rmSync(later, { recursive: true, force: true }); }
  // and the skill leaves them out of the record in the same words
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  assert.ok(skill.includes('leaving out `LOCKED.md`, `.gitkeep`, build byproducts and every `.log` or `.out`'), 'the record rule does not leave out every .log and .out');
});

// ── wi-20261203-ingest-later-log-same-stem ──────────────────────────────────
// A .log or .out left in the inbox when /ingest moved its source out is excused
// only by a manifest row of its own, written by that ingest. The source's row
// alone (Item cell raw/inbox/<stem>.tex), which the manifest keeps on every
// run, excuses nothing: a log of the same stem dropped in later is unsorted.

/** The rule the check applies, in the same words in the skill and both manuals. */
const LEFTOVER_RULE = 'A `.log` or `.out` that stays in `raw/inbox/` after `/ingest` moved its source out of the same folder is excused only by a manifest row of its own, which the ingest that moved the source writes: its path in the inbox, alone in its cell, and `no: byproduct`. A later run never writes a `no: byproduct` row for a `.log` or `.out` that arrived after its source was moved out: that file is unsorted, whatever the source\'s row says.';

/** Move a file inside `root`, as /ingest's step 1 does. */
function moveIn(root, from, to) {
  mkdirSync(dirname(join(root, to)), { recursive: true });
  renameSync(join(root, from), join(root, to));
}
/** Append rows to the manifest as written: [Item, class, Now at, Kept in git?]. */
function rowsInManifest(root, rows) {
  const p = join(root, 'raw', 'MANIFEST.md');
  writeFileSync(p, readFileSync(p, 'utf8') + rows.map(([item, cls, at, kept]) => `| ${item} | ${cls} | ${at} | ${kept} | sorted |\n`).join(''));
}
const SOURCE_ROW = ['raw/inbox/analysis.tex', 'drafts', 'raw/drafts/analysis.tex', 'yes'];
const LEFTOVER_ROW = ['raw/inbox/analysis.log', 'byproduct', 'raw/inbox/analysis.log', 'no: byproduct'];
const countLine = (out) => out.split('\n').find((l) => l.startsWith('ingest-check:'));

test('a .log dropped into the inbox after an earlier ingest moved its source out is unsorted', () => {
  // an earlier ingest moved analysis.tex out of the inbox, with no log beside it
  const root = repo({ 'raw/drafts/analysis.tex': '% invented\n' });
  try {
    rowsInManifest(root, [SOURCE_ROW]);
    assert.equal(check(root).status, 0, check(root).out);
    // weeks later the author drops a Stata log of the same stem
    writeFileSync(join(root, 'raw', 'inbox', 'analysis.log'), 'invented Stata log\n');
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /unsorted in raw\/inbox\/[\s\S]*raw\/inbox\/analysis\.log\s+→ its name does not say/);
    assert.match(countLine(out), /^ingest-check: 1\/2 /, out);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a .log left beside its source on the ingest that moves it is not counted, by its own row', () => {
  const root = repo(prefixed('raw/inbox/', { 'analysis.tex': '% invented\n', 'analysis.log': '', 'analysis.aux': '' }));
  try {
    // before the move: beside its source, a byproduct
    assert.doesNotMatch(check(root).out, /raw\/inbox\/analysis\.log/);
    moveIn(root, 'raw/inbox/analysis.tex', 'raw/drafts/analysis.tex');
    // the ingest that moves the source writes the source's row and the leftover's own
    rowsInManifest(root, [SOURCE_ROW, LEFTOVER_ROW]);
    const { status, out } = check(root);
    assert.equal(status, 0, out);
    assert.doesNotMatch(out, /raw\/inbox\/analysis\.log/);
    assert.match(countLine(out), /^ingest-check: 1\/1 /, out);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the source\'s row alone no longer excuses the log it left: the leftover needs its own row', () => {
  const root = repo(prefixed('raw/inbox/', { 'analysis.tex': '% invented\n', 'analysis.log': '' }));
  try {
    moveIn(root, 'raw/inbox/analysis.tex', 'raw/drafts/analysis.tex');
    rowsInManifest(root, [SOURCE_ROW]);
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.ok(out.includes('raw/inbox/analysis.log'), out);
    // a row of its own that says something other than `no: byproduct` excuses nothing either
    rowsInManifest(root, [['raw/inbox/analysis.log', 'unknown', 'raw/inbox/analysis.log', 'no: waiting for your answer']]);
    assert.equal(check(root).status, 1, check(root).out);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('a leftover recorded by that ingest stays excused on later checks; a new file of its stem is unsorted', () => {
  const root = repo(prefixed('raw/inbox/', { 'analysis.tex': '% invented\n', 'analysis.log': '' }));
  try {
    moveIn(root, 'raw/inbox/analysis.tex', 'raw/drafts/analysis.tex');
    rowsInManifest(root, [SOURCE_ROW, LEFTOVER_ROW]);
    // a later ingest sorts something else and keeps every earlier row
    writeFileSync(join(root, 'raw', 'inbox', 'notes.md'), '# invented notes\n');
    assert.equal(check(root).status, 1, 'notes.md waits');
    moveIn(root, 'raw/inbox/notes.md', 'raw/drafts/notes.md');
    rowsInManifest(root, [['raw/inbox/notes.md', 'drafts', 'raw/drafts/notes.md', 'yes']]);
    let { status, out } = check(root);
    assert.equal(status, 0, out);
    assert.match(countLine(out), /^ingest-check: 2\/2 /, out);
    // the leftover's row names one file: a .out of the same stem, or a log in another folder, is the author's
    writeFileSync(join(root, 'raw', 'inbox', 'analysis.out'), 'invented SAS output\n');
    mkdirSync(join(root, 'raw', 'inbox', 'sub'), { recursive: true });
    writeFileSync(join(root, 'raw', 'inbox', 'sub', 'analysis.log'), 'invented Stata log\n');
    ({ status, out } = check(root));
    assert.equal(status, 1, out);
    assert.ok(out.includes('raw/inbox/analysis.out'), out);
    assert.ok(out.includes('raw/inbox/sub/analysis.log'), out);
    assert.doesNotMatch(out, /raw\/inbox\/analysis\.log/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the skill, AGENTS.md and KNOWLEDGE.md state the rule for a leftover log the way the check applies it', () => {
  for (const path of ['.claude/skills/ingest/SKILL.md', 'AGENTS.md', 'KNOWLEDGE.md']) {
    const text = read(path).replace(/\s+/g, ' ');
    assert.ok(text.includes(LEFTOVER_RULE), `${path} does not state the rule`);
    // what a later run never writes is a `no: byproduct` row, not any row: the late file gets
    // the row of an `unknown` file waiting for the author's answer
    assert.ok(!text.includes('A later run never writes one'), `${path} says a later run writes no row at all`);
  }
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  // the table's byproduct row no longer lets the source's row alone excuse a log
  const row = skill.split('| `byproduct` |')[1].split('| `unknown` |')[0];
  assert.doesNotMatch(row, /as its manifest row's Item cell records/);
  assert.match(row, /a manifest row of its own/);
  // a same-stem source that left the inbox on an earlier run is "no such file" for a late log
  assert.match(row, /with no such file \(or with one that left the inbox on an earlier run, before this `\.log` or `\.out` arrived\) is not a byproduct/);
  // the late file: code or unknown, the question offers deletion, and /ingest deletes nothing
  assert.ok(skill.includes('any other is `unknown`, and your question tells the author that if it is only build output they may delete it, which clears the check. You delete nothing.'), 'the skill does not say what happens to a late log');
  // INBOX.md tells the author the same in its own words
  const inbox = read('raw/INBOX.md').replace(/\s+/g, ' ');
  assert.ok(inbox.includes('on the run that moved its source'), 'INBOX.md does not say only that run leaves a log behind');
  assert.ok(inbox.includes('If one you dropped in later is only build output, you may delete it yourself, which clears the check; `/ingest` deletes nothing.'), 'INBOX.md does not say the author may delete a late build log');
});

// ── wi-20261207-ingest-skill-wording-leftovers ──────────────────────────────
// Places where the manual made a session running /ingest guess. Each test holds
// the one reading, in the same words wherever two manuals speak of it.

const flatDoc = (rel) => read(rel).replace(/\s+/g, ' ');
/** The skill from one heading or sentence up to another, lines joined. */
function skillPart(from, to) {
  const skill = flatDoc('.claude/skills/ingest/SKILL.md');
  const at = skill.indexOf(from);
  const end = skill.indexOf(to, at + from.length);
  assert.ok(at >= 0 && end > at, `the skill has no part from "${from}" to "${to}"`);
  return skill.slice(at, end);
}

test('a byproduct that stays in the inbox has a stated "Now at" cell, one the check accepts', () => {
  const manifestStep = skillPart('Then write **`raw/MANIFEST.md`**', '## 2. Inventory');
  assert.ok(manifestStep.includes('The row of a byproduct that stays in the inbox says "Now at" `raw/inbox/<its path>` and "Kept in git?" `no: byproduct`.'), 'the skill does not say what "Now at" holds for a byproduct left in the inbox');
});

test('INBOX.md says one thing about what may be left in the inbox', () => {
  const inbox = flatDoc('raw/INBOX.md');
  assert.doesNotMatch(inbox, /should be empty again/);
  assert.doesNotMatch(inbox, /lists every file still in the inbox/);
  assert.ok(inbox.includes('Besides `.dataimago-keep`, two things may stay when it finishes: build leftovers (`.aux`, `.DS_Store` …) and a file too large for git, which `raw/MANIFEST.md` records as such.'), 'INBOX.md does not name what may stay');
  assert.ok(inbox.includes('Anything else still there is waiting for your answer'), 'INBOX.md does not say what any other file left there is');
});

test('a file waiting for the author\'s answer is not a gap, in the skill and in KNOWLEDGE.md', () => {
  const RULE = 'A file waiting in `raw/inbox/` for the author\'s answer is not a gap and gets no work item.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'KNOWLEDGE.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not state the rule`);
  const step6 = skillPart('## 6. The report', '## 7. Hand-off');
  assert.ok(step6.includes('A gap is an entry of `gaps[]` in the inventory'), 'step 6 does not say what a gap is');
});

test('the visibility sentence is put in the report when private material is set aside, on this run or an earlier one', () => {
  const RULE = 'Private material is set aside when `raw/MANIFEST.md` has a `no: private` row, from this run or an earlier one.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'AGENTS.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not say when private material counts as set aside`);
  const skill = flatDoc('.claude/skills/ingest/SKILL.md');
  assert.doesNotMatch(skill, /Then put one sentence at the top of the report/);
  assert.ok(skill.includes('If private material is set aside, check the repository\'s visibility'), 'the check still goes by this run\'s moves');
  assert.ok(skill.includes('If private material is set aside, also put one sentence at the top of the report, by what the visibility check found'), 'the sentence at the top of the report has no condition');
  assert.ok(skill.includes('When none is, the check is not run and the report has no such sentence.'), 'the skill does not say what happens with nothing set aside');
  const agents = flatDoc('AGENTS.md');
  assert.ok(agents.includes('If private material is set aside, check the repository\'s visibility before pushing'), 'AGENTS.md still keys the check off this run\'s moves');
  assert.ok(agents.includes('When none is, the check is not run and the report has no such sentence.'), 'AGENTS.md does not say what happens with nothing set aside');
  assert.ok(!agents.includes('If `/ingest` set anything aside there'), 'AGENTS.md still has the old condition');
});

test('a glossary with no term to cite is not written, as an overview with nothing to cite is not', () => {
  const step4 = skillPart('## 4. Synthesis', '## 5.');
  assert.ok(step4.includes('when no sources page defines a term, write no glossary and open a gap'), 'step 4 does not say what to do with no term');
});

test('the page contract has a type for index.md and log.md and asks them for no sources, as the skill does', () => {
  const RULE = '`wiki/index.md` and `wiki/log.md` are the wiki\'s own catalog and history and rest on no source: their `type:` is `index` and `log`, and neither has a `sources:` line.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'KNOWLEDGE.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not state the rule`);
  const knowledge = flatDoc('KNOWLEDGE.md');
  const types = knowledge.match(/type: (source \|.*?) created:/)[1].split('|').map((t) => t.trim());
  for (const t of ['index', 'log']) assert.ok(types.includes(t), `the type list has no ${t}`);
  // nothing else in the manual still counts those two pages as lacking something
  assert.ok(knowledge.includes('on any other page, a missing `sources:` makes it a guess'), 'the contract still calls every page without sources a guess');
  assert.ok(knowledge.includes('pages other than `index.md` and `log.md` with no `sources:`'), 'Lint still counts index.md and log.md');
  const sample = knowledge.slice(knowledge.indexOf('sources: [raw/research/rubin-1976.pdf]'), knowledge.indexOf('tags: [..]'));
  assert.ok(sample.includes('never an empty list (index.md and log.md have no sources: line)'), 'the frontmatter sample asks every page for sources');
});

test('both manuals say the proposals record is not written when the tool lists no file', () => {
  const clause = 'not written when `node tools/ingest-sources.mjs` lists no file under `package:` or `generated:`, and one from an earlier run is then left as it is';
  for (const manual of ['AGENTS.md', 'KNOWLEDGE.md']) assert.ok(writesList(manual).includes(clause), `${manual} does not give the skill's condition for the record`);
  assert.ok(skillPart('## 6. The report', '## 7. Hand-off').includes('one from an earlier run is left as it is'), 'the skill does not say an earlier record is left');
  // the workflow bullet goes by what the tool lists, not by a package or a folder existing
  const bullet = flatDoc('KNOWLEDGE.md').split('- **Ingest (`/ingest`)**')[1].split('- **Import manuscript')[0];
  assert.doesNotMatch(bullet, /If you have an R package/);
  assert.ok(bullet.includes('When `node tools/ingest-sources.mjs` lists a file under `package:` or `generated:`'), 'the workflow does not give the condition');
});

// ── wi-20261207-ingest-leftover-by-path-and-soft-spots ──────────────────────
// More places where the manual made a session running /ingest guess.

test("a data file's page holds its name and header, in the skill and in raw/README.md", () => {
  const RULE = 'A data file gets a `wiki/sources/` page that holds only its name and what its header row says: its contents are never summarized.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'raw/README.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not state the rule`);
  const row = read('raw/README.md').split('\n').find((l) => l.startsWith('| `data/` |'));
  assert.doesNotMatch(row, /never summarized in `wiki\/`/);
});

test('write 1 says what stays in the inbox, in AGENTS.md and KNOWLEDGE.md', () => {
  const RULE = '`/ingest` moves each file it can place out of `raw/inbox/` into its category, on each run (creating a category folder an older repository lacks); a build byproduct, a file too large for git and a file waiting for the author\'s answer stay there.';
  for (const manual of ['AGENTS.md', 'KNOWLEDGE.md']) {
    assert.ok(writesList(manual).includes(RULE), `${manual}'s first write reads as every file leaving the inbox`);
  }
});

test('the report begins with the visibility sentence, and nothing else claims first place', () => {
  const step6 = skillPart('## 6. The report', '## 7. Hand-off');
  assert.doesNotMatch(step6, /say so first/);
  assert.ok(step6.includes('The report runs in this order. If private material is set aside, its first sentence is the visibility sentence of step 1 and its second says that private material was set aside. Then the scene'), 'step 6 does not give one order');
  // review round 1: no second instruction about what the report leads with
  assert.doesNotMatch(step6, /Lead with/);
});

test('all four visibility results are sentences to write, marked alike', () => {
  const list = skillPart('The sentences:', '## 2. Inventory');
  for (const [result, sentence] of [
    ['`PUBLIC`', '**this repository is public: make it private before you push**'],
    ['`INTERNAL`', '**this repository is visible to everyone in your organization: make it private before you push**'],
    ['The check failed or gave anything else', '**check that this repository is private before you push**'],
    ['`PRIVATE`', '**the set-aside files stay out of git and this repository is private, so its visibility needs no change**'],
  ]) assert.ok(list.includes(`- ${result}: ${sentence}`), `${result} has no sentence marked like the others`);
});

test("a spec still holding the template's prompt is no interview answer, in the skill and in KNOWLEDGE.md", () => {
  const RULE = 'A field of `dataimago-spec.yaml` still holding the template\'s prompt or placeholder (such as "What is the central question your dissertation answers?" or "Your University") is unset, not an interview answer: nothing is taken from it.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'KNOWLEDGE.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not state the rule`);
  assert.ok(skillPart('## 4. Synthesis', '## 5.').includes(RULE), 'the overview step does not state it');
});

test('each missing value or kind of claim is a gap of its own', () => {
  const step2 = skillPart('## 2. Inventory', '## 3. Sources pages');
  assert.ok(step2.includes('One entry never covers two gaps: a value you cannot cite has its own (the degree and the year are two entries), and so has a kind of claim above of which you can name no value at all (no bibliography, say).'), 'step 2 does not say how gaps are counted');
});

test('each report names its sources, and the ingest report names none that needs an accepted proposal', () => {
  const step6 = skillPart('## 6. The report', '## 7. Hand-off');
  assert.ok(step6.includes('Its `type:` is `analysis` and its `sources:` names the records it is written from: `raw/MANIFEST.md` and `raw/inventory/corpus-inventory.yaml`, and `raw/inventory/package-proposals.md` too when that file exists, since the report lists its proposals'), 'step 6 does not give the report its sources');
  assert.ok(step6.includes('It names no other path: a file of the R package or of `wiki/generated/` there turns the check red'), 'step 6 does not keep package paths out of the report\'s sources');
  const imported = flatDoc('.claude/skills/import-manuscript/SKILL.md');
  assert.ok(imported.includes('Its `type:` is `analysis` and its `sources:` names the files under `raw/manuscript/` you converted from; where the dissertation stays in the referenced repository, `raw/inventory/corpus-inventory.yaml`.'), '/import-manuscript does not give its report sources');
  // the reason for "no other path": the check refuses a seeded page resting on the package with no accepted row
  const page = (sources) => `---\ntitle: Ingest report\ntype: analysis\nsources: [${sources}]\ncurated: false\ngenerator: dissertation-app-template/ingest\n---\n\nInvented.\n`;
  const records = 'raw/MANIFEST.md, raw/inventory/corpus-inventory.yaml';
  for (const [sources, status] of [[records, 0], [`${records}, packages/r-packages/janepkg/DESCRIPTION`, 1]]) {
    const root = repo({ 'wiki/analyses/ingest-report.md': page(sources) });
    try { assert.equal(check(root).status, status, check(root).out); } finally { rmSync(root, { recursive: true, force: true }); }
  }
});

test('index.md and log.md are seeded pages like the others, in the skill and in KNOWLEDGE.md', () => {
  const RULE = 'In every other respect they are seeded pages like any other: `curated: false` and `generator: dissertation-app-template/ingest`.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'KNOWLEDGE.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not state the rule`);
});

test('a file set aside as private gets no claim in the inventory, in the skill, AGENTS.md and KNOWLEDGE.md', () => {
  const RULE = 'A file set aside as private gets no claim in `raw/inventory/corpus-inventory.yaml`: its record is its `no: private` row in `raw/MANIFEST.md` and the containment list in `.dataimago/content.yaml`, and the inventory never repeats its name or its columns.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'AGENTS.md', 'KNOWLEDGE.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not state the rule`);
  assert.ok(skillPart('## 2. Inventory', '## 3. Sources pages').includes(RULE), 'the inventory step does not state it');
  // a stand-alone run's inventory is committed later, so it holds to the same
  assert.ok(skillPart('## 2. Inventory', '## 3. Sources pages').includes('In a stand-alone run this holds for every file you class `private`.'));
});

test('review round 1: calling log.md seeded does not let any run rewrite it', () => {
  const RULE = 'Those two lines never make `wiki/log.md` one to overwrite: on every run, `--bootstrap` included, an entry is added at its top and the entries already there stay as written.';
  for (const doc of ['.claude/skills/ingest/SKILL.md', 'KNOWLEDGE.md']) assert.ok(flatDoc(doc).includes(RULE), `${doc} does not state the exception`);
  assert.ok(skillPart('## 0. Orient', '## 1. Classify').includes('overwrite seeded pages (those whose `generator:` is `dissertation-app-template/ingest`) too, `wiki/log.md` excepted (step 4).'), 'step 0 lets --bootstrap overwrite the log');
});

test('review round 2: every sentence letting --bootstrap overwrite seeded pages excepts wiki/log.md', () => {
  assert.ok(flatDoc('KNOWLEDGE.md').includes('`/ingest --bootstrap` overwrites seeded pages too, `wiki/log.md` excepted.'), "KNOWLEDGE.md's rule has no exception");
  assert.ok(flatDoc('.claude/skills/ingest/SKILL.md').includes('`/ingest --bootstrap` to overwrite seeded pages, `wiki/log.md` excepted)'), "the skill's opening has no exception");
});
