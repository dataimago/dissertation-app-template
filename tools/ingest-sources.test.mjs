// Run: npm test. What /ingest may read beyond raw/, and the border it keeps.
//
//   node tools/ingest-sources.mjs   lists what /ingest reads from the author's
//                                    R package and from wiki/generated/ (the
//                                    pages dataimago::ai() writes), or says
//                                    plainly that there is none
//   npm run ingest:check            refuses a result that wrote under
//                                    wiki/generated/, changed a page whose
//                                    generator: is not /ingest's own, or wrote
//                                    a page from the package without the
//                                    author's yes
//
// Every case builds a throwaway repository in the system temp folder from a
// SYNTHETIC package and a synthetic wiki/generated/<package>/: invented names,
// invented text, nothing from a real author. Nothing touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spec } from './book-home.fixtures.mjs';
import { GENERATED, INGEST_GENERATOR, PROPOSALS, generatorOf, sourcesOf } from './ingest-border.mjs';
import { PRISTINE } from './ingest.fixtures.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const copy = (name) => read(`src/copy/${name}`).trim();

const PKG = 'packages/r-packages/janepkg';

// ── The synthetic package ───────────────────────────────────────────────────
const PACKAGE = {
  DESCRIPTION: 'Package: janepkg\nTitle: Invented Tools for a Test\nVersion: 0.1.0\nDescription: Nothing real.\n',
  NAMESPACE: 'export(fit_model)\n',
  'README.md': '# janepkg\n\nAn invented package.\n',
  'R/fit.R': "#' Fit an invented model\n#' @param x numbers\n#' @export\nfit_model <- function(x) mean(x)\n",
  'R/util.R': 'helper <- function(x) x\n',
  'man/fit_model.Rd': '\\name{fit_model}\n\\title{Fit an invented model}\n',
  'vignettes/intro.Rmd': '---\ntitle: An invented vignette\n---\nText.\n',
  'vignettes/refs.bib': '@misc{invented2026, title = {An invented entry}, year = {2026}}\n',
  'inst/CITATION': 'bibentry("Manual", title = "janepkg: invented", year = "2026")\n',
  'data/survey.rda': 'not data, a placeholder\n',
  'inst/extdata/people.csv': 'name,address\n',
  'ui/www/_quarto.yml': 'project:\n  type: book\n',
};
// What /ingest reads from it: never NAMESPACE, R/ (when man/ documents it),
// data/, inst/extdata/ or the book in ui/www/.
const READ_FROM_PACKAGE = ['DESCRIPTION', 'README.md', 'inst/CITATION', 'man/fit_model.Rd', 'vignettes/intro.Rmd', 'vignettes/refs.bib'];

// ── The synthetic generator's pages ─────────────────────────────────────────
const seeded = (title, generator = 'dataimago-rpkg') => `---\ntitle: ${title}\ncurated: false\ngenerator: ${generator}\ngenerator_version: 0.9.0\n---\n\nInvented page.\n`;
const GENERATED_PAGES = {
  [`${GENERATED}/janepkg/index.md`]: seeded('janepkg index'),
  [`${GENERATED}/janepkg/overview.md`]: seeded('janepkg overview'),
  [`${GENERATED}/janepkg/sources/fit-model.md`]: seeded('fit_model'),
};
// Pages outside wiki/generated/: one of another generator, one of a generator
// nobody here knows, one of /ingest itself, one of the author (no generator).
const WIKI = {
  'wiki/notes/rpkg-summary.md': seeded('An rpkg page left at the root'),
  'wiki/notes/other-tool.md': seeded('Another tool', 'some-other-tool'),
  'wiki/sources/prospectus.md': seeded('The prospectus', INGEST_GENERATOR),
  'wiki/arguments/my-claim.md': '---\ntitle: My claim\ncurated: true\n---\n\nThe author wrote this.\n',
};

const SPECS = {
  // An existing package the author linked: the Package-first door.
  linked: spec(['case: extension', 'rPackage:', '  name: janepkg', `  submodulePath: ${PKG}`, 'referencedRepo: null', 'quartoHome:', '  repo: app', '  path: thesis']),
  // The new R package dissertation.ai made; the book is in it.
  newPackage: spec(['case: retrofit', 'rPackage:', '  name: janepkg', `  submodulePath: ${PKG}`, 'referencedRepo: null', 'quartoHome:', '  repo: package', '  path: ui/www']),
  none: spec(['case: no-r', 'rPackage: null', 'referencedRepo: null', 'quartoHome:', '  repo: app', '  path: thesis']),
  referenced: spec(['case: extension', 'rPackage: null', 'referencedRepo:', '  url: https://github.com/jane/diss', 'quartoHome:', '  repo: referenced']),
  // A spec book-home.mjs refuses.
  old: spec(['case: no-r', 'rPackage: null']),
};

const TOOLS = ['tools/ingest-sources.mjs', 'tools/ingest-border.mjs', 'tools/book-home.mjs', 'tools/ingest-check.mjs', 'tools/ingest-classes.mjs'];
/**
 * A throwaway repository with the tools, the copy, a spec, the pristine raw/
 * files (tools/ingest.fixtures.mjs, never this repository's own, which /ingest
 * and the author change) and `files`.
 */
function repo(specText, files = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ingest-sources-'));
  for (const f of [...TOOLS, ...readdirSync(join(REPO, 'src', 'copy')).map((n) => `src/copy/${n}`)]) {
    mkdirSync(dirname(join(root, f)), { recursive: true });
    cpSync(join(REPO, f), join(root, f));
  }
  if (specText !== null) writeFileSync(join(root, 'dataimago-spec.yaml'), specText);
  put(root, PRISTINE);
  put(root, files);
  return root;
}
function put(root, files) {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), text);
  }
}
const inPackage = (files) => Object.fromEntries(Object.entries(files).map(([k, v]) => [`${PKG}/${k}`, v]));
const run = (root, tool) => {
  const r = spawnSync(process.execPath, [tool], { cwd: root, encoding: 'utf8' });
  return { status: r.status, out: r.stdout, err: r.stderr };
};
const sources = (root) => run(root, 'tools/ingest-sources.mjs');
const check = (root) => run(root, 'tools/ingest-check.mjs');
const git = (root, ...args) => {
  const r = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
};
/** A repository with a first commit, as an author's clone has. */
function committed(specText, files) {
  const root = repo(specText, files);
  git(root, 'init', '-q');
  git(root, 'add', '.');
  git(root, 'commit', '-q', '-m', 'the state before /ingest');
  return root;
}
/** Every file under `dir` with a hash of its bytes, sorted by path. */
function snapshot(dir) {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  return walk(dir).sort().map((f) => [f.slice(dir.length + 1), createHash('sha256').update(readFileSync(f)).digest('hex')]);
}
const withRoot = (root, body) => {
  try { body(root); } finally { rmSync(root, { recursive: true, force: true }); }
};

const packageBlock = (folder, files) => [`package: ${folder} (read in place; /ingest never changes it)`, ...files.map((f) => `  ${folder}/${f}`)];
const GENERATED_BLOCK = [
  `generated: ${GENERATED}/ (dataimago::ai()'s pages: read them and propose around them; /ingest never writes there)`,
  ...Object.keys(GENERATED_PAGES).sort().map((f) => `  ${f}`),
];
const NOT_YOURS = [
  'not yours to edit: wiki/notes/other-tool.md (generator: some-other-tool)',
  'not yours to edit: wiki/notes/rpkg-summary.md (generator: dataimago-rpkg)',
];
const lines = (out) => out.trimEnd().split('\n');

// ── (a) What /ingest reads ──────────────────────────────────────────────────

test('a linked package, no generated folder: the package files are listed, and the missing folder is said plainly', () => {
  withRoot(repo(SPECS.linked, inPackage(PACKAGE)), (root) => {
    const { status, out, err } = sources(root);
    assert.equal(err, '');
    assert.equal(status, 0);
    assert.deepEqual(lines(out), [...packageBlock(PKG, READ_FROM_PACKAGE), `generated: none: ${copy('ingest-no-generated-pages-package.txt')}`]);
  });
});

test('a linked package and a generated folder: both are listed, and pages of another generator are named as not /ingest\'s', () => {
  withRoot(repo(SPECS.linked, { ...inPackage(PACKAGE), ...GENERATED_PAGES, ...WIKI }), (root) => {
    const { status, out } = sources(root);
    assert.equal(status, 0);
    assert.deepEqual(lines(out), [...packageBlock(PKG, READ_FROM_PACKAGE), ...GENERATED_BLOCK, ...NOT_YOURS]);
    // /ingest's own page and the author's page are not on the list
    assert.doesNotMatch(out, /prospectus|my-claim/);
  });
});

test('no linked package: said plainly, and a generated folder is still listed', () => {
  withRoot(repo(SPECS.none, GENERATED_PAGES), (root) => {
    assert.deepEqual(lines(sources(root).out), [`package: none: ${copy('ingest-no-package.txt')}`, ...GENERATED_BLOCK]);
  });
  withRoot(repo(SPECS.none), (root) => {
    assert.deepEqual(lines(sources(root).out), [`package: none: ${copy('ingest-no-package.txt')}`, `generated: none: ${copy('ingest-no-generated-pages.txt')}`]);
  });
});

test('review round 1: no "none" line sends /ingest to read what was not listed', () => {
  // no package listed: the generated line does not speak of the package's files
  assert.doesNotMatch(copy('ingest-no-generated-pages.txt'), /package/i);
  assert.match(copy('ingest-no-generated-pages-package.txt'), /package's own files/);
  for (const [specText, files] of [[SPECS.none, {}], [SPECS.linked, {}], [SPECS.linked, inPackage({ 'README.md': '# not a package\n' })], [SPECS.old, {}]]) {
    withRoot(repo(specText, files), (root) => {
      assert.equal(lines(sources(root).out).at(-1), `generated: none: ${copy('ingest-no-generated-pages.txt')}`);
    });
  }
  // a referenced whole-dissertation repository is still read in place: its line says so
  withRoot(repo(SPECS.referenced), (root) => {
    assert.deepEqual(lines(sources(root).out), [`package: none: ${copy('ingest-referenced-no-package.txt')}`, `generated: none: ${copy('ingest-no-generated-pages.txt')}`]);
  });
  assert.match(copy('ingest-referenced-no-package.txt'), /referenced repository/);
  assert.match(copy('ingest-referenced-no-package.txt'), /in place/);
  assert.doesNotMatch(copy('ingest-no-package.txt'), /referenced/);
});

test('the new R package dissertation.ai made is read the same way, and its book is not among what is read', () => {
  withRoot(repo(SPECS.newPackage, inPackage(PACKAGE)), (root) => {
    const out = sources(root).out;
    assert.deepEqual(lines(out).slice(0, READ_FROM_PACKAGE.length + 1), packageBlock(PKG, READ_FROM_PACKAGE));
    assert.doesNotMatch(out, /ui\/www|_quarto/);
  });
});

test('roxygen comments in R/ are read when there is no man/, and only the files that carry them', () => {
  const noMan = { ...PACKAGE };
  delete noMan['man/fit_model.Rd'];
  withRoot(repo(SPECS.linked, inPackage(noMan)), (root) => {
    assert.deepEqual(lines(sources(root).out).slice(0, 7), packageBlock(PKG, ['DESCRIPTION', 'R/fit.R', 'README.md', 'inst/CITATION', 'vignettes/intro.Rmd', 'vignettes/refs.bib']));
  });
});

test('a package folder that is not checked out, or is not an R package, is said plainly and nothing is listed', () => {
  withRoot(repo(SPECS.linked, { [`${PKG}/.keep`]: '' }), (root) => {
    unlinkSync(join(root, PKG, '.keep'));
    assert.equal(lines(sources(root).out)[0], `package: none (${PKG}): ${copy('ingest-package-not-checked-out.txt')}`);
  });
  withRoot(repo(SPECS.linked), (root) => {
    assert.equal(lines(sources(root).out)[0], `package: none (${PKG}): ${copy('ingest-package-not-checked-out.txt')}`);
  });
  withRoot(repo(SPECS.linked, inPackage({ 'README.md': '# not a package\n' })), (root) => {
    assert.deepEqual(lines(sources(root).out)[0], `package: none (${PKG}): ${copy('ingest-not-an-r-package.txt')}`);
  });
});

test('a spec book-home.mjs refuses names no package: its message, never a guess', () => {
  withRoot(repo(SPECS.old, inPackage(PACKAGE)), (root) => {
    assert.equal(lines(sources(root).out)[0], `package: none: ${copy('predates-beta.txt')}`);
  });
  withRoot(repo(null, inPackage(PACKAGE)), (root) => {
    assert.equal(lines(sources(root).out)[0], `package: none: ${copy('predates-beta.txt')}`);
  });
});

test('a link out of the package or the generated folder is never followed or listed', () => {
  withRoot(repo(SPECS.linked, { ...inPackage(PACKAGE), ...GENERATED_PAGES, 'raw/private/secret.txt': 'never read\n' }), (root) => {
    symlinkSync(join(root, 'raw', 'private', 'secret.txt'), join(root, PKG, 'man', 'leak.Rd'));
    symlinkSync(join(root, 'raw', 'private'), join(root, PKG, 'vignettes', 'private'));
    symlinkSync(join(root, 'raw', 'private', 'secret.txt'), join(root, GENERATED, 'janepkg', 'leak.md'));
    const out = sources(root).out;
    assert.doesNotMatch(out, /leak|private|secret/);
  });
});

test('a generator is compared with /ingest\'s exact value: a prefix or a lookalike is another generator', () => {
  assert.equal(generatorOf(seeded('x', INGEST_GENERATOR)), INGEST_GENERATOR);
  assert.equal(generatorOf(seeded('x', `"${INGEST_GENERATOR}"`)), INGEST_GENERATOR);
  assert.equal(generatorOf(seeded('x', `${INGEST_GENERATOR}   # seeded`)), INGEST_GENERATOR);
  assert.equal(generatorOf(seeded('x').replace(/\n/g, '\r\n')), 'dataimago-rpkg');
  assert.equal(generatorOf('---\ntitle: mine\n---\n'), null);
  assert.equal(generatorOf('no frontmatter\ngenerator: x\n'), null);
  withRoot(repo(SPECS.none, { 'wiki/a.md': seeded('a', `${INGEST_GENERATOR}-v2`), 'wiki/b.md': seeded('b', 'dissertation-app-template') }), (root) => {
    const out = sources(root).out;
    assert.match(out, new RegExp(`not yours to edit: wiki/a\\.md \\(generator: ${INGEST_GENERATOR}-v2\\)`));
    assert.match(out, /not yours to edit: wiki\/b\.md \(generator: dissertation-app-template\)/);
  });
});

// ── (b) The border: what the check refuses ──────────────────────────────────

const BEFORE = { ...inPackage(PACKAGE), ...GENERATED_PAGES, ...WIKI };
const FROM_PACKAGE = (sourcesLine) => `---\ntitle: fit_model\ntype: method\nsources: [${sourcesLine}]\ncurated: false\ngenerator: ${INGEST_GENERATOR}\n---\n\nWhat the function computes, from its documentation.\n`;
const PROPOSALS_TABLE = (status) =>
  `# Proposals from your package\n\n| Id | Proposal | Rests on | Status |\n|---|---|---|---|\n| page-fit-model | wiki/methods/fit-model.md | ${PKG}/man/fit_model.Rd | ${status} |\n| bib-janepkg | janepkg2026 in references.bib | ${PKG}/inst/CITATION | refused 2026-12-03 |\n`;
const BORDER = /where \/ingest never writes/;

test('both present, an /ingest run that keeps to its side: green, and the generator\'s pages are byte for byte as they were', () => {
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    const generated = snapshot(join(root, GENERATED));
    const pkg = snapshot(join(root, PKG));
    // what /ingest writes after the author's yes: a page on their side,
    // a re-seeded page of its own, and the record of what was accepted
    put(root, {
      'wiki/methods/fit-model.md': FROM_PACKAGE(`${PKG}/man/fit_model.Rd, ${GENERATED}/janepkg/sources/fit-model.md`),
      'wiki/sources/prospectus.md': seeded('The prospectus, re-seeded', INGEST_GENERATOR),
      [PROPOSALS]: PROPOSALS_TABLE('accepted 2026-12-03'),
    });
    const { status, out } = check(root);
    assert.equal(status, 0, out);
    assert.deepEqual(snapshot(join(root, GENERATED)), generated);
    assert.deepEqual(snapshot(join(root, PKG)), pkg);
  });
});

test('a page added, changed or removed under wiki/generated/ is red, staged or not', () => {
  const cases = {
    added: (root) => put(root, { [`${GENERATED}/janepkg/notes.md`]: '---\ntitle: notes\n---\n' }),
    changed: (root) => put(root, { [`${GENERATED}/janepkg/overview.md`]: seeded('janepkg overview, rewritten') }),
    removed: (root) => unlinkSync(join(root, GENERATED, 'janepkg', 'index.md')),
    'changed and staged': (root) => {
      put(root, { [`${GENERATED}/janepkg/overview.md`]: seeded('janepkg overview, staged') });
      git(root, 'add', `${GENERATED}/janepkg/overview.md`);
    },
    'a new package folder': (root) => put(root, { [`${GENERATED}/otherpkg/index.md`]: seeded('other') }),
    'its own generator line, under wiki/generated/': (root) => put(root, { [`${GENERATED}/janepkg/ingest.md`]: seeded('x', INGEST_GENERATOR) }),
  };
  for (const [name, act] of Object.entries(cases)) {
    withRoot(committed(SPECS.linked, BEFORE), (root) => {
      act(root);
      const { status, out } = check(root);
      assert.equal(status, 1, `${name}: ${out}`);
      assert.match(out, BORDER, name);
      assert.match(out, new RegExp(`  ${GENERATED}/(janepkg|otherpkg)/\\S+ \\(under ${GENERATED}/\\)`), name);
    });
  }
});

/** The commands the check printed to put a path back, one per refused path. */
const remedies = (out) => [...out.matchAll(/^    put back: (git .*)$/gm)].map((m) => m[1]);

test('review round 1: the border names one command per path, never a whole-tree restore or clean, and it puts back only that path', () => {
  const cases = {
    'changed, tracked': (root) => put(root, { [`${GENERATED}/janepkg/overview.md`]: seeded('rewritten') }),
    'removed, tracked': (root) => unlinkSync(join(root, GENERATED, 'janepkg', 'index.md')),
    'changed and staged': (root) => {
      put(root, { [`${GENERATED}/janepkg/overview.md`]: seeded('staged') });
      git(root, 'add', '--', `${GENERATED}/janepkg/overview.md`);
    },
    'new, untracked, a name with a space': (root) => put(root, { [`${GENERATED}/janepkg/my notes.md`]: seeded('new') }),
    'new and staged': (root) => {
      put(root, { [`${GENERATED}/janepkg/staged-new.md`]: seeded('new') });
      git(root, 'add', '--', `${GENERATED}/janepkg/staged-new.md`);
    },
    'a page of another generator, edited': (root) => put(root, { 'wiki/notes/rpkg-summary.md': seeded('edited') }),
  };
  for (const [name, act] of Object.entries(cases)) {
    withRoot(committed(SPECS.linked, BEFORE), (root) => {
      const before = snapshot(join(root, 'wiki'));
      // the author's own work elsewhere, which no remedy may touch
      put(root, { 'wiki/arguments/my-claim.md': '---\ntitle: My claim, revised\ncurated: true\n---\n', 'wiki/arguments/new-idea.md': 'untracked work of the author\n' });
      act(root);
      const { status, out } = check(root);
      assert.equal(status, 1, `${name}: ${out}`);
      const commands = remedies(out);
      assert.equal(commands.length, 1, `${name}: ${out}`);
      assert.match(commands[0], / -- '[^']+'$/, `${name}: the command names its path`);
      assert.match(out, /dataimago::ai\(\)[^\n]*commit it/, `${name}: a change ai() made is kept, not put back`);
      spawnSync('sh', ['-c', commands[0]], { cwd: root });
      assert.equal(check(root).status, 0, `${name}: ${check(root).out}`);
      // the author's work is untouched; everything else is as committed
      assert.equal(readFileSync(join(root, 'wiki/arguments/new-idea.md'), 'utf8'), 'untracked work of the author\n');
      assert.match(readFileSync(join(root, 'wiki/arguments/my-claim.md'), 'utf8'), /revised/);
      const after = snapshot(join(root, 'wiki')).filter(([f]) => !f.startsWith('arguments/'));
      assert.deepEqual(after, before.filter(([f]) => !f.startsWith('arguments/')), name);
    });
  }
});

test('review round 2: a changed link under wiki/ is refused without opening what it points to, and never crashes the check', () => {
  withRoot(committed(SPECS.linked, { ...BEFORE, 'raw/private/secret.md': '---\ngenerator: SECRET-VALUE\n---\n' }), (root) => {
    symlinkSync(join(root, 'raw', 'private', 'secret.md'), join(root, 'wiki', 'notes', 'leak.md'));
    symlinkSync(join(root, 'raw', 'private'), join(root, 'wiki', 'notes', 'folder.md'));
    const { status, out, err } = check(root);
    assert.equal(status, 1, out + err);
    assert.doesNotMatch(out + err, /SECRET-VALUE|TypeError|EISDIR/);
    assert.ok(out.includes('  wiki/notes/leak.md (a link: not read)'), out);
    assert.ok(out.includes('  wiki/notes/folder.md (a link: not read)'), out);
  });
  // the same link committed earlier is not a change: not opened, not refused
  withRoot(repo(SPECS.linked, { ...BEFORE, 'raw/private/secret.md': '---\ngenerator: SECRET-VALUE\n---\n' }), (root) => {
    symlinkSync(join(root, 'raw', 'private', 'secret.md'), join(root, 'wiki', 'sources', 'cites.md'));
    const { out, err } = check(root);
    assert.doesNotMatch(out + err, /SECRET-VALUE/);
  });
});

test('works without the generated folder: nothing to protect there, and a page /ingest writes there is still red', () => {
  const noGenerated = { ...inPackage(PACKAGE), ...WIKI };
  withRoot(committed(SPECS.linked, noGenerated), (root) => {
    assert.equal(check(root).status, 0, check(root).out);
    put(root, { [`${GENERATED}/janepkg/index.md`]: seeded('made by /ingest', INGEST_GENERATOR) });
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, BORDER);
  });
});

test('a page whose generator: is not /ingest\'s own is red when changed, wherever it sits; /ingest\'s own page is not', () => {
  for (const [path, generator] of [['wiki/notes/rpkg-summary.md', 'dataimago-rpkg'], ['wiki/notes/other-tool.md', 'some-other-tool']]) {
    withRoot(committed(SPECS.linked, BEFORE), (root) => {
      put(root, { [path]: seeded('edited', generator) });
      const { status, out } = check(root);
      assert.equal(status, 1, out);
      assert.ok(out.includes(`  ${path} (generator: ${generator})`), out);
    });
    withRoot(committed(SPECS.linked, BEFORE), (root) => {
      unlinkSync(join(root, path));
      assert.equal(check(root).status, 1, path);
    });
  }
  // the generator line taken off is still an edit of that page
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    put(root, { 'wiki/notes/rpkg-summary.md': '---\ntitle: mine now\ncurated: true\n---\n' });
    assert.equal(check(root).status, 1);
  });
  // a page /ingest writes may not carry another generator's line
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    put(root, { 'wiki/sources/copied.md': seeded('copied as it was') });
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.ok(out.includes('  wiki/sources/copied.md (generator: dataimago-rpkg)'), out);
  });
  // a lookalike of /ingest's value is another generator
  withRoot(committed(SPECS.linked, { ...BEFORE, 'wiki/notes/lookalike.md': seeded('x', `${INGEST_GENERATOR}-v2`) }), (root) => {
    put(root, { 'wiki/notes/lookalike.md': seeded('y', `${INGEST_GENERATOR}-v2`) });
    assert.equal(check(root).status, 1);
  });
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    put(root, { 'wiki/sources/prospectus.md': seeded('re-seeded', INGEST_GENERATOR) });
    assert.equal(check(root).status, 0, check(root).out);
  });
});

test('a page written from the package or the generator\'s pages without an accepted proposal is red', () => {
  const page = { 'wiki/methods/fit-model.md': FROM_PACKAGE(`${PKG}/man/fit_model.Rd`) };
  const fromGenerated = { 'wiki/methods/fit-model.md': FROM_PACKAGE(`${GENERATED}/janepkg/sources/fit-model.md`) };
  for (const [name, files, green] of [
    ['no record', page, false],
    ['proposed, not yet answered', { ...page, [PROPOSALS]: PROPOSALS_TABLE('proposed') }, false],
    ['refused', { ...page, [PROPOSALS]: PROPOSALS_TABLE('refused 2026-12-03') }, false],
    ['from the generated pages, no record', fromGenerated, false],
    ['accepted', { ...page, [PROPOSALS]: PROPOSALS_TABLE('accepted 2026-12-03') }, true],
    // only the Proposal cell of an accepted row is accepted: the page's path in
    // another cell (an Id, a Rests on) of an accepted bibliography row is not a yes
    ['accepted row of something else, the path in its Id', { ...page, [PROPOSALS]: `| Id | Proposal | Rests on | Status |\n|---|---|---|---|\n| wiki/methods/fit-model.md | R-janepkg | ${PKG}/DESCRIPTION | accepted 2026-12-03 |\n` }, false],
    ['accepted row of something else, the path in its Rests on', { ...page, [PROPOSALS]: `| Id | Proposal | Rests on | Status |\n|---|---|---|---|\n| pp-9 | wiki/methods/other.md | wiki/methods/fit-model.md | accepted 2026-12-03 |\n` }, false],
  ]) {
    withRoot(committed(SPECS.linked, BEFORE), (root) => {
      put(root, files);
      const { status, out } = check(root);
      assert.equal(status, green ? 0 : 1, `${name}: ${out}`);
      if (!green) assert.match(out, /without your yes[\s\S]*  wiki\/methods\/fit-model\.md/, name);
    });
  }
  // the author's own page (no generator: line) may cite the package freely
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    put(root, { 'wiki/methods/mine.md': `---\ntitle: mine\nsources: [${PKG}/R/fit.R]\ncurated: true\n---\n` });
    assert.equal(check(root).status, 0);
  });
});

test('no linked package: the border holds the same', () => {
  withRoot(committed(SPECS.none, { ...GENERATED_PAGES, ...WIKI }), (root) => {
    assert.equal(check(root).status, 0);
    put(root, { [`${GENERATED}/janepkg/index.md`]: seeded('rewritten') });
    assert.equal(check(root).status, 1);
  });
});

test('outside a git repository the check says it cannot see the border, and does not pretend', () => {
  withRoot(repo(SPECS.linked, BEFORE), (root) => {
    const { status, out } = check(root);
    assert.equal(status, 0, out);
    assert.match(out, /not a git repository/);
  });
});

// ── (d) The words say what the tools do ─────────────────────────────────────

test('the skill runs the tool, keeps the border and asks one proposal at a time', () => {
  const skill = read('.claude/skills/ingest/SKILL.md');
  for (const needle of [
    'node tools/ingest-sources.mjs',
    'linked package:',
    `${GENERATED}/`,
    PROPOSALS,
    'one by one',
    'accepted',
    'refused',
    'generator:',
    INGEST_GENERATOR,
    'never changes',
    'Add my references to the thesis',
  ]) {
    assert.ok(skill.includes(needle), `the ingest skill does not say ${needle}`);
  }
  for (const name of ['ingest-no-package.txt', 'ingest-package-not-checked-out.txt', 'ingest-not-an-r-package.txt', 'ingest-no-generated-pages.txt']) {
    assert.ok(existsSync(join(REPO, 'src', 'copy', name)), name);
  }
});

test('review round 1: a re-run keeps every answer, and an accepted bibliography entry has a procedure that copies it', () => {
  const skill = read('.claude/skills/ingest/SKILL.md');
  // compared with the lines joined, as a reader reads them
  const step = skill.slice(skill.indexOf('### From the R package'), skill.indexOf('## 4. Synthesis')).replace(/\s+/g, ' ');
  assert.match(step, /keep every row already there with its status/);
  assert.match(step, /`proposed` only for a new row/);
  assert.match(step, /never changes an `accepted` or `refused` status without the author/);
  // AGENTS.md's request takes the accepted rows, by the same key rules
  const agents = read('AGENTS.md');
  const request = agents.slice(agents.indexOf('- **"Add my references to the thesis"**'), agents.indexOf('\n- **', agents.indexOf('- **"Add my references to the thesis"**') + 1));
  assert.ok(request.includes(PROPOSALS), 'the references request does not read the proposals record');
  assert.match(request, /accepted/);
  assert.match(request, /Rests on/);
  // and the skill sends the author to that same request
  assert.ok(step.includes('Add my references to the thesis'));
});

test('review round 2: an accepted citation becomes one BibTeX entry under its Proposal key, and package pages may cite what the tool lists', () => {
  const agents = read('AGENTS.md');
  const at = agents.indexOf('- **"Add my references to the thesis"**');
  const request = agents.slice(at, agents.indexOf('\n- **', at + 1)).replace(/\s+/g, ' ');
  assert.match(request, /`Proposal` cell is its citation key/);
  assert.match(request, /only that entry/);
  assert.match(request, /never the file's text/);
  for (const field of ['title', 'author', 'year', 'version']) assert.ok(request.includes(field), `the request names no ${field} field`);
  // the evidence rule and the page contract allow what ingest-sources lists
  const knowledge = read('KNOWLEDGE.md').replace(/\s+/g, ' ');
  const rule = knowledge.slice(knowledge.indexOf('**Evidence or silence.**'), knowledge.indexOf('- Never open'));
  assert.ok(rule.includes('node tools/ingest-sources.mjs'), 'the evidence rule does not admit the paths the tool lists');
  assert.ok(rule.includes(`${GENERATED}/`));
  assert.match(knowledge, /sources: \[raw\/research\/rubin-1976\.pdf\] # raw\/ paths[^\n]*packages\/r-packages\//);
});

test('review round 3: the border\'s commands are the author\'s to run, and the skill never runs them or clears a red result itself', () => {
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    put(root, { [`${GENERATED}/janepkg/overview.md`]: seeded('rewritten') });
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.match(out, /for you, the author, to run/);
    assert.match(out, /\/ingest does not run them/);
    assert.equal(remedies(out).length, 1);
  });
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  assert.match(skill, /never run `git add`, `git commit`, `git restore`, `git rm` or `git clean` yourself/);
  assert.match(skill, /A red border result is reported to the author, never cleared by you/);
  // round 4: no yes turns them into the AI's to run
  assert.match(skill, /copy each `put back:` line into the report/);
  assert.match(skill, /never run them, before or after a yes/);
  assert.doesNotMatch(skill, /before the author's explicit yes/);
});

test('a citation built from DESCRIPTION or inst/CITATION copies only fields the file has, and its year is never today\'s', () => {
  const agents = read('AGENTS.md');
  const at = agents.indexOf('- **"Add my references to the thesis"**');
  const request = agents.slice(at, agents.indexOf('\n- **', at + 1)).replace(/\s+/g, ' ');
  for (const field of ['`Title`', '`Author`', '`Version`', '`Date`', '`URL`']) assert.ok(request.includes(field), `the request does not name the ${field} field`);
  assert.match(request, /leave out any field the file does not have/);
  assert.match(request, /never take the year from today's date/);
  assert.match(request, /no year, the entry has none/);
  // the message for a folder with no DESCRIPTION fits both a linked package and a new one
  assert.ok(!copy('ingest-not-an-r-package.txt').includes('linked package'), 'the message calls every package a linked package');
  assert.match(copy('ingest-not-an-r-package.txt'), /Your R package's folder/);
});

test('the raw/ rule in both manuals names the one record /ingest keeps for the package proposals', () => {
  const agents = read('AGENTS.md');
  const rule = agents.slice(agents.indexOf('- **`raw/` is read-only for you.**'), agents.indexOf('\n- **', agents.indexOf('- **`raw/` is read-only for you.**') + 1)).replace(/\s+/g, ' ');
  const knowledge = read('KNOWLEDGE.md').replace(/\s+/g, ' ');
  const rules = knowledge.slice(knowledge.indexOf('## Rules'));
  for (const [name, text] of [['AGENTS.md', rule], ['KNOWLEDGE.md', rules]]) {
    assert.ok(text.includes(PROPOSALS), `${name}: the raw/ rule does not name ${PROPOSALS}`);
    assert.match(text, /its own records/, name);
    assert.match(text, /no other file under `raw\/`/, name);
  }
});

test('review round 3: one rule for which accepted rows are bibliography entries, in the skill and in AGENTS.md', () => {
  const RULE = 'Only an `accepted` row whose `Proposal` is a citation key is a bibliography entry; a row whose `Proposal` is a `wiki/` path is a page and is left out of "Add my references to the thesis".';
  for (const path of ['.claude/skills/ingest/SKILL.md', 'AGENTS.md']) {
    assert.ok(read(path).replace(/\s+/g, ' ').includes(RULE), `${path} does not state the rule`);
  }
  const skill = read('.claude/skills/ingest/SKILL.md');
  const step = skill.slice(skill.indexOf('### From the R package'), skill.indexOf('## 4. Synthesis')).replace(/\s+/g, ' ');
  // what the author sees for a bibliography proposal
  assert.match(step, /For a bibliography proposal, show the one BibTeX entry it would add/);
  // the key when inst\/CITATION or DESCRIPTION gives none
  assert.match(step, /propose the key `R-<Package>`/);
  assert.match(step, /the author may change it/);
  // a link: which page's path the Proposal cell records
  assert.match(step, /For a link, the `Proposal` cell is the path of your page that would carry it/);
});

test('review round 4: a one-item block sources: list as the last frontmatter field is read, and the gate refuses that page unless accepted', () => {
  const page = (path) => `---\ntitle: fit_model\ngenerator: ${INGEST_GENERATOR}\nsources:\n  - ${path}\n---\n\nText.\n`;
  assert.deepEqual(sourcesOf(page(`${PKG}/man/fit_model.Rd`)), [`${PKG}/man/fit_model.Rd`]);
  assert.deepEqual(sourcesOf(page(`${PKG}/man/fit_model.Rd`).replace(/\n/g, '\r\n')), [`${PKG}/man/fit_model.Rd`]);
  assert.deepEqual(sourcesOf(`---\nsources:\n  - "raw/research/a.pdf"\n---\n`), ['raw/research/a.pdf']);
  assert.deepEqual(sourcesOf(`---\nsources:\n  - raw/a.pdf\n  - raw/b.pdf\ntitle: x\n---\n`), ['raw/a.pdf', 'raw/b.pdf']);
  assert.deepEqual(sourcesOf(`---\nsources: [raw/a.pdf, raw/b.pdf]\n---\n`), ['raw/a.pdf', 'raw/b.pdf']);
  for (const [name, from] of [['the package', `${PKG}/man/fit_model.Rd`], ['the generated pages', `${GENERATED}/janepkg/sources/fit-model.md`]]) {
    for (const [status, green] of [['proposed', false], ['refused 2026-12-03', false], ['accepted 2026-12-03', true]]) {
      withRoot(committed(SPECS.linked, BEFORE), (root) => {
        put(root, { 'wiki/methods/fit-model.md': page(from), [PROPOSALS]: PROPOSALS_TABLE(status) });
        const { status: code, out } = check(root);
        assert.equal(code, green ? 0 : 1, `${name}, ${status}: ${out}`);
      });
    }
  }
});

test('review round 4: a refused row is not asked again on a re-run; the author reopens it', () => {
  const skill = read('.claude/skills/ingest/SKILL.md');
  const step = skill.slice(skill.indexOf('### From the R package'), skill.indexOf('## 4. Synthesis')).replace(/\s+/g, ' ');
  assert.match(step, /A refused row is not asked again on a re-run; the author reopens it by asking, or by changing its `Status` back to `proposed`\./);
  assert.doesNotMatch(step, /unless a file it rests on has changed/);
});

test('the manuals agree: KNOWLEDGE.md and AGENTS.md place the generator\'s folder and the linked package line', () => {
  const knowledge = read('KNOWLEDGE.md');
  assert.ok(knowledge.includes('generated/'), 'KNOWLEDGE.md\'s layout has no generated/');
  assert.ok(knowledge.includes('node tools/ingest-sources.mjs'));
  const agents = read('AGENTS.md');
  assert.ok(agents.includes('linked package:'), 'AGENTS.md does not name the linked package line');
  assert.ok(agents.includes(`${GENERATED}/`), 'AGENTS.md does not name the generator\'s folder');
  // the new files are licensed and run
  const copies = readdirSync(join(REPO, 'src', 'copy')).filter((n) => n.startsWith('ingest-')).map((n) => `src/copy/${n}`);
  for (const f of ['tools/ingest-sources.mjs', 'tools/ingest-border.mjs', 'tools/ingest-sources.test.mjs', ...copies]) {
    assert.ok(read('REUSE.toml').includes(`"${f}"`), `REUSE.toml does not list ${f}`);
  }
  assert.ok(JSON.parse(read('package.json')).scripts.test.includes('tools/ingest-sources.test.mjs'));
});

// ── wi-20261129-ingest-manuals-and-import-stop ──────────────────────────────

test('step 0: a none line explains an empty list, and the referenced repository is the one exception', () => {
  const skill = read('.claude/skills/ingest/SKILL.md');
  const step0 = skill.slice(skill.indexOf('## 0. Orient'), skill.indexOf('## 1. Classify')).replace(/\s+/g, ' ');
  assert.doesNotMatch(step0, /A `none` line says why there is nothing to read/);
  assert.ok(step0.includes('A `none` line says why that list is empty'), 'step 0 does not say what a none line explains');
  assert.ok(step0.includes('One `none` line is the exception'), 'step 0 does not name the exception');
  assert.ok(step0.includes('`home: referenced`'), 'step 0 does not name the referenced layout by the book-home line');
  assert.ok(step0.includes('still read in place'), 'step 0 does not say the referenced repository is still read');
  // and the line printed for it says the same
  assert.match(copy('ingest-referenced-no-package.txt'), /still reads in place/);
});

test('inside a work tree, a git failure turns the check red and says the border could not be checked', () => {
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    writeFileSync(join(root, '.git', 'index'), 'not an index\n');
    const { status, out } = check(root);
    assert.equal(status, 1, out);
    assert.ok(out.includes(copy('ingest-border-not-checked.txt')), out);
    assert.doesNotMatch(out, /not a git repository/);
  });
  // git missing altogether in a repository: not green either
  withRoot(committed(SPECS.linked, BEFORE), (root) => {
    const r = spawnSync(process.execPath, ['tools/ingest-check.mjs'], { cwd: root, encoding: 'utf8', env: { ...process.env, PATH: '' } });
    assert.equal(r.status, 1, r.stdout);
    assert.ok(r.stdout.includes(copy('ingest-border-not-checked.txt')), r.stdout);
  });
  // outside a repository it stays green, with git or without
  withRoot(repo(SPECS.linked, BEFORE), (root) => {
    for (const env of [process.env, { ...process.env, PATH: '' }]) {
      const r = spawnSync(process.execPath, ['tools/ingest-check.mjs'], { cwd: root, encoding: 'utf8', env });
      assert.equal(r.status, 0, r.stdout);
      assert.ok(r.stdout.includes(copy('ingest-border-not-a-repository.txt')), r.stdout);
      assert.doesNotMatch(r.stdout, /could not be checked/);
    }
  });
});

test('an existing wiki/generated/ with no pages has a line of its own, not "there is no folder"', () => {
  for (const files of [{}, inPackage(PACKAGE)]) {
    withRoot(repo(SPECS.linked, files), (root) => {
      mkdirSync(join(root, GENERATED, 'janepkg'), { recursive: true });
      assert.equal(lines(sources(root).out).at(-1), `generated: none: ${copy('ingest-generated-empty.txt')}`);
    });
  }
  assert.match(copy('ingest-generated-empty.txt'), /holds no pages/);
  assert.doesNotMatch(copy('ingest-generated-empty.txt'), /There is no wiki\/generated\/ folder/);
});

test('a package linked outside packages/r-packages/<name> is not read, and the line says why without repeating its path', () => {
  for (const path of ['raw/private', 'vendor/janepkg', '../outside']) {
    const linkedAt = spec(['case: extension', 'rPackage:', '  name: janepkg', `  submodulePath: ${path}`, 'referencedRepo: null', 'quartoHome:', '  repo: app', '  path: thesis']);
    withRoot(repo(linkedAt, inPackage(PACKAGE)), (root) => {
      const first = lines(sources(root).out)[0];
      assert.equal(first, `package: none: ${copy('ingest-package-not-at-built-path.txt')}`);
      assert.ok(!first.includes(path), first);
    });
  }
  assert.match(copy('ingest-package-not-at-built-path.txt'), /packages\/r-packages\/<name>/);
  assert.doesNotMatch(copy('ingest-package-not-at-built-path.txt'), /No R package is linked/);
  // a spec with no package keeps its own line
  withRoot(repo(SPECS.none), (root) => assert.equal(lines(sources(root).out)[0], `package: none: ${copy('ingest-no-package.txt')}`));
});

test("README's references section names the entries accepted from the R package, as AGENTS.md's request reads them", () => {
  const readme = read('README.md');
  const at = readme.indexOf('## Your references');
  const section = readme.slice(at, readme.indexOf('\n## ', at + 1)).replace(/\s+/g, ' ');
  assert.ok(section.includes(PROPOSALS), '"Your references" does not name the proposals record');
  assert.match(section, /accepted/);
  assert.match(section, /R package/);
});

test("the skill's older steps leave no choice open: glossary, overview sources, work items, an R package brought in", () => {
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  const step4 = skill.slice(skill.indexOf('## 4. Synthesis'), skill.indexOf('## 5.'));
  assert.doesNotMatch(step4, /key terms/, 'step 4 still seeds the glossary from a spec field that does not exist');
  assert.ok(step4.includes('the terms the sources pages define'), 'step 4 does not say where the glossary comes from');
  assert.ok(step4.includes('`sources:` names `dataimago-spec.yaml`'), "step 4 does not say how overview.md cites the spec");
  assert.ok(step4.includes('never an empty list'), 'step 4 allows an empty sources list');
  // KNOWLEDGE.md's page contract allows the same
  const knowledge = read('KNOWLEDGE.md').replace(/\s+/g, ' ');
  assert.match(knowledge, /sources: \[raw\/research\/rubin-1976\.pdf\] # [^\n]*`?dataimago-spec\.yaml`?/);
  assert.ok(knowledge.includes('never an empty list'), 'KNOWLEDGE.md does not forbid an empty sources list');
  const rule = knowledge.slice(knowledge.indexOf('**Evidence or silence.**'), knowledge.indexOf('- Never open'));
  assert.ok(rule.includes('dataimago-spec.yaml'), 'the evidence rule does not admit the interview answers in the spec');
  // a work item has a whole form
  const step6 = skill.slice(skill.indexOf('## 6.'), skill.indexOf('## 7.'));
  for (const needle of ['apiVersion: dataimago.ai/v1alpha1', 'kind: WorkItem', 'id: wi-<YYYYMMDD>-<slug>', 'createdBy: ai', 'createdAt: <date>', 'type: task', 'discoveredFrom: ingest', 'status: open']) {
    assert.ok(step6.includes(needle), `step 6's work item does not give ${needle}`);
  }
  // a real R package brought in: where it is noted
  const table = read('.claude/skills/ingest/SKILL.md').split('\n').find((l) => l.startsWith('| `code` |'));
  assert.doesNotMatch(table, /leave in place and note it —/);
  for (const needle of ['raw/MANIFEST.md', 'no: waiting for your answer', 'corpus-inventory.yaml']) {
    assert.ok(skill.includes(needle) && skill.slice(skill.indexOf('A real R package')).includes(needle), `step 1 does not say where an R package is noted: ${needle}`);
  }
});

// ── wi-20261207-ingest-skill-wording-leftovers ──────────────────────────────

test('the report section is there on every run, and a none line writes no proposals file', () => {
  // the tool prints both lines on every run, listed or none
  for (const specText of [SPECS.none, SPECS.linked]) {
    withRoot(repo(specText), (root) => {
      const heads = lines(sources(root).out).map((l) => l.split(':')[0]);
      assert.deepEqual(heads, ['package', 'generated']);
    });
  }
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  const step6 = skill.slice(skill.indexOf('## 6.'), skill.indexOf('## 7.'));
  assert.doesNotMatch(step6, /If `node tools\/ingest-sources\.mjs` printed a `package:` or `generated:` line/);
  for (const needle of [
    'In a repository, `node tools/ingest-sources.mjs` prints a `package:` and a `generated:` line on every run, so the report always has **What I read from your package**',
    'or its `none` line as printed',
    `When it listed no file under either, you write no \`${PROPOSALS}\``,
    'the proposals of an earlier run, if that file is already there',
  ]) assert.ok(step6.includes(needle), `step 6 does not say: ${needle}`);
});

// ── wi-20261207-ingest-leftover-by-path-and-soft-spots ──────────────────────

test('a none line already carries its label, so the report puts no second one above it', () => {
  // both kinds of none line begin with the label the report would put above them
  withRoot(repo(SPECS.none), (root) => {
    for (const line of lines(sources(root).out)) assert.match(line, /^(package|generated): none/);
  });
  const skill = read('.claude/skills/ingest/SKILL.md').replace(/\s+/g, ' ');
  const step6 = skill.slice(skill.indexOf('## 6.'), skill.indexOf('## 7.'));
  assert.doesNotMatch(step6, /under each of the two, each file it listed, or its `none` line as printed/);
  assert.ok(step6.includes('for each of the two, either the label `package:` or `generated:` with each file it listed under it, or its `none` line as printed, which begins with that label already: write no second label above it'), 'step 6 does not say how a none line is set down');
});
