// The one table of specs that tools/book-home.mjs, the session-start hook
// (.claude/hooks/orient.sh) and the landing page (src/app/page.tsx) must all
// answer the same way. tools/book-home.test.mjs runs each of the three against
// every row. A row is a whole dataimago-spec.yaml as text (what an author's
// file holds, hand edits included) and what must be named:
//   { book, home, packageFolder?, linkedPackage?, linkedElsewhere? }   the book folder, or
//   { refusal }                      which message (a file name in src/copy/).
// Add a row here when a new spelling turns up; never add a second table.

export const PREDATES = 'predates-beta';
export const UNSUPPORTED = 'unsupported-book-folder';

const PKG = 'packages/r-packages/janepkg';
const THESIS = { book: 'thesis', home: 'app' };
const REFERENCED = { book: 'thesis', home: 'referenced' };
const IN_PACKAGE = { book: `${PKG}/ui/www`, home: 'package', packageFolder: PKG };
// An existing package the author linked: the book is thesis/ here, and the
// package is named only so that /ingest can read it; nothing writes in it.
const LINKED = { ...THESIS, linkedPackage: PKG };
// A package linked at a folder that is not packages/r-packages/<name>: not
// named, and not read, but known to be there, so /ingest can say why.
const ELSEWHERE = { ...THESIS, linkedElsewhere: true };

/**
 * A spec as the hub writes it (block style, two-space indent). `source` is the
 * lines under `source:`; the same words under `vertical:` must never count.
 */
export function spec(source) {
  return [
    'apiVersion: dataimago.ai/v1alpha1',
    'metadata:',
    '  name: jane-dissertation',
    'source:',
    ...source.map((line) => `  ${line}`),
    'vertical:',
    '  dissertation:',
    '    thesis:',
    '      quartoHome:',
    '        repo: package',
    '        path: ui/www',
    '      rPackage:',
    '        submodulePath: raw/private',
    '',
  ].join('\n');
}

const rPackage = (submodulePath = PKG, name = 'janepkg') => [
  'rPackage:',
  `  name: ${name}`,
  '  submoduleUrl: https://github.com/jane/janepkg',
  ...(submodulePath === null ? [] : [`  submodulePath: ${submodulePath}`]),
];
const NO_PACKAGE = ['rPackage: null'];
const NO_REFERENCE = ['referencedRepo: null'];
const REFERENCE = ['referencedRepo:', '  url: https://github.com/jane/diss'];
const home = (...lines) => ['quartoHome:', ...lines.map((l) => `  ${l}`)];

const APP = home('repo: app', 'path: thesis');
const PACKAGE = home('repo: package', 'path: ui/www');
const noR = (h) => spec(['case: no-r', ...NO_PACKAGE, ...NO_REFERENCE, ...h]);
const newPackage = (pkg, h = PACKAGE) => spec(['case: retrofit', ...pkg, ...NO_REFERENCE, ...h]);
const linked = (pkg, h = APP) => spec(['case: extension', ...pkg, ...NO_REFERENCE, ...h]);
const referenced = (h) => spec(['case: extension', ...NO_PACKAGE, ...REFERENCE, ...h]);

export const FIXTURES = [
  // ── The three homes the hub writes ────────────────────────────────────────
  { name: 'no R package: thesis/ here', spec: noR(APP), expect: THESIS },
  { name: 'an existing R package linked: thesis/ here, never the package', spec: linked(rPackage()), expect: LINKED },
  { name: 'a new R package: its ui/www/', spec: newPackage(rPackage()), expect: IN_PACKAGE },
  { name: 'a referenced whole-dissertation repository', spec: referenced(home('repo: referenced')), expect: REFERENCED },
  { name: 'a referenced repository with path: thesis', spec: referenced(home('repo: referenced', 'path: thesis')), expect: REFERENCED },

  // ── Spellings of those homes an editor or a hand edit produces ────────────
  { name: 'CRLF line endings', spec: noR(APP).replace(/\n/g, '\r\n'), expect: THESIS },
  { name: 'CRLF line endings, a new R package', spec: newPackage(rPackage()).replace(/\n/g, '\r\n'), expect: IN_PACKAGE },
  { name: 'a byte-order mark', spec: `﻿${noR(APP)}`, expect: THESIS },
  { name: 'app: the path left out is the default', spec: noR(home('repo: app')), expect: THESIS },
  { name: 'package: the path left out is the default', spec: newPackage(rPackage(), home('repo: package')), expect: IN_PACKAGE },
  { name: 'quoted values', spec: noR(home('repo: "app"', "path: 'thesis'")), expect: THESIS },
  { name: 'a quoted package folder, as the template ships it', spec: newPackage(rPackage(`"${PKG}"`)), expect: IN_PACKAGE },
  { name: 'trailing comments on the values', spec: noR(home('repo: app   # this repository', 'path: thesis # the default')), expect: THESIS },
  {
    name: 'comment lines inside the block, at any indent',
    spec: noR(['# where the book lives', 'quartoHome:', '# the repository', '  repo: app', '      # its folder', '  path: thesis']),
    expect: THESIS,
  },
  { name: 'blank lines inside the block', spec: noR(['', 'quartoHome:', '', '  repo: app', '  path: thesis']), expect: THESIS },
  {
    name: 'a four-space indent',
    spec: 'source:\n    case: no-r\n    rPackage: null\n    quartoHome:\n        repo: app\n        path: thesis\n',
    expect: THESIS,
  },
  { name: 'source is the last block, no final newline', spec: 'source:\n  rPackage: null\n  quartoHome:\n    repo: app', expect: THESIS },
  { name: 'rPackage left out altogether', spec: spec(['case: no-r', ...APP]), expect: THESIS },
  { name: 'rPackage: ~', spec: spec(['case: no-r', 'rPackage: ~', ...APP]), expect: THESIS },
  { name: 'submodulePath absent: packages/r-packages/<name>', spec: newPackage(rPackage(null)), expect: IN_PACKAGE },
  { name: 'submodulePath null', spec: newPackage(rPackage('null')), expect: IN_PACKAGE },
  { name: 'submodulePath ~', spec: newPackage(rPackage('~')), expect: IN_PACKAGE },
  { name: 'submodulePath empty', spec: newPackage(rPackage('')), expect: IN_PACKAGE },
  { name: 'submodulePath ""', spec: newPackage(rPackage('""')), expect: IN_PACKAGE },
  {
    name: 'a package name with the characters a name allows',
    spec: newPackage(rPackage('packages/r-packages/data.table_2-x', 'data.table_2-x')),
    expect: { book: 'packages/r-packages/data.table_2-x/ui/www', home: 'package', packageFolder: 'packages/r-packages/data.table_2-x' },
  },
  {
    name: 'an existing package linked at a path under raw/: the book is still thesis/, and no package folder is named',
    spec: linked(rPackage('raw/private')),
    expect: ELSEWHERE,
  },
  // ── An existing package linked: named only at packages/r-packages/<name> ──
  { name: 'linked: submodulePath absent is packages/r-packages/<name>', spec: linked(rPackage(null)), expect: LINKED },
  { name: 'linked: a quoted package folder', spec: linked(rPackage(`"${PKG}"`)), expect: LINKED },
  { name: 'linked: the path left out of quartoHome', spec: linked(rPackage(), home('repo: app')), expect: LINKED },
  { name: 'linked: CRLF line endings', spec: linked(rPackage()).replace(/\n/g, '\r\n'), expect: LINKED },
  ...['raw', 'raw/janepkg', '../raw/private', 'packages/r-packages/..', 'packages/r-packages/a/b', '/abs/pkg', 'vendor/janepkg', 'false'].map((submodulePath) => ({
    name: `linked: package folder ${JSON.stringify(submodulePath)} is not named, and the book is still thesis/`,
    spec: linked(rPackage(submodulePath)),
    expect: ELSEWHERE,
  })),
  { name: 'linked: no submodulePath and a name that climbs out is not named', spec: linked(rPackage(null, '../../raw')), expect: ELSEWHERE },
  {
    name: 'linked: an rPackage with neither name nor submodulePath names no package',
    spec: linked(['rPackage:', '  submoduleUrl: https://github.com/jane/janepkg']),
    expect: THESIS,
  },

  // ── A spec from before the beta ───────────────────────────────────────────
  { name: 'old spec: no quartoHome, no R', spec: spec(['case: no-r', ...NO_PACKAGE, ...NO_REFERENCE]), expect: { refusal: PREDATES } },
  { name: 'old spec: no quartoHome, an R package', spec: spec(['case: extension', ...rPackage(), ...NO_REFERENCE]), expect: { refusal: PREDATES } },
  { name: 'old spec: no quartoHome, a referenced repository', spec: spec(['case: extension', ...NO_PACKAGE, ...REFERENCE]), expect: { refusal: PREDATES } },
  {
    name: 'old spec: rPackage.quartoRoot and no quartoHome',
    spec: spec(['case: retrofit', ...rPackage(), '  quartoRoot: ui/www', ...NO_REFERENCE]),
    expect: { refusal: PREDATES },
  },
  {
    name: 'old spec: rPackage.quartoRoot beside a quartoHome',
    spec: spec(['case: retrofit', ...rPackage(), '  quartoRoot: ui/www', ...NO_REFERENCE, ...PACKAGE]),
    expect: { refusal: PREDATES },
  },
  { name: 'no source block', spec: 'apiVersion: dataimago.ai/v1alpha1\nmetadata:\n  name: jane\n', expect: { refusal: PREDATES } },
  { name: 'an empty file', spec: '', expect: { refusal: PREDATES } },
  { name: 'quartoHome: null', spec: spec(['case: no-r', ...NO_PACKAGE, 'quartoHome: null']), expect: { refusal: PREDATES } },

  // ── Each mismatch: a quartoHome that does not fit the rest of source ───────
  { name: 'mismatch: referencedRepo set with repo: app', spec: referenced(APP), expect: { refusal: PREDATES } },
  { name: 'mismatch: referencedRepo set with repo: package', spec: spec(['case: extension', ...rPackage(), ...REFERENCE, ...PACKAGE]), expect: { refusal: PREDATES } },
  { name: 'mismatch: repo: package with no rPackage', spec: noR(PACKAGE), expect: { refusal: PREDATES } },
  { name: 'mismatch: repo: package with rPackage left out', spec: spec(['case: retrofit', ...PACKAGE]), expect: { refusal: PREDATES } },
  {
    name: 'mismatch: repo: package with an rPackage that has neither name nor submodulePath',
    spec: spec(['case: retrofit', 'rPackage:', '  submoduleUrl: https://github.com/jane/janepkg', ...PACKAGE]),
    expect: { refusal: PREDATES },
  },
  { name: 'mismatch: repo: referenced with no referencedRepo', spec: noR(home('repo: referenced')), expect: { refusal: PREDATES } },
  {
    name: 'mismatch: repo: referenced with an rPackage as well',
    spec: spec(['case: extension', ...rPackage(), ...REFERENCE, ...home('repo: referenced')]),
    expect: { refusal: PREDATES },
  },
  { name: 'a repo the rule does not know', spec: noR(home('repo: elsewhere', 'path: thesis')), expect: { refusal: PREDATES } },
  { name: 'a quartoHome with no repo', spec: noR(home('path: thesis')), expect: { refusal: PREDATES } },
  { name: 'a repo that is a shell command is text, never run', spec: noR(home('repo: $(echo RAN-IT)', 'path: thesis')), expect: { refusal: PREDATES } },

  // ── A form this reader does not read: refused, never guessed ──────────────
  { name: 'flow style quartoHome', spec: spec(['case: no-r', ...NO_PACKAGE, 'quartoHome: {repo: app, path: thesis}']), expect: { refusal: PREDATES } },
  { name: 'flow style source', spec: 'source: {rPackage: null, quartoHome: {repo: app}}\n', expect: { refusal: PREDATES } },
  { name: 'an anchor on the value', spec: noR(home('repo: &r app', 'path: thesis')), expect: { refusal: PREDATES } },
  { name: 'an alias as the value', spec: noR(home('repo: *r', 'path: thesis')), expect: { refusal: PREDATES } },
  { name: 'a block scalar as the value', spec: noR(['quartoHome:', '  repo: |', '    app', '  path: thesis']), expect: { refusal: PREDATES } },
  { name: 'a value continued on the next line', spec: noR(['quartoHome:', '  repo: app', '  path: thesis', '    /chapters']), expect: { refusal: PREDATES } },
  { name: 'quartoHome twice', spec: noR([...APP, ...home('repo: package')]), expect: { refusal: PREDATES } },
  { name: 'repo twice', spec: noR(home('repo: app', 'repo: package')), expect: { refusal: PREDATES } },
  { name: 'source twice', spec: `${noR(APP)}source:\n  quartoHome:\n    repo: package\n`, expect: { refusal: PREDATES } },
  { name: 'a quoted key', spec: spec(['case: no-r', ...NO_PACKAGE, '"quartoHome":', '  repo: app']), expect: { refusal: PREDATES } },
  { name: 'a tab in the indent', spec: 'source:\n  rPackage: null\n  quartoHome:\n\t  repo: app\n', expect: { refusal: PREDATES } },
  { name: 'an unterminated quote', spec: noR(home('repo: "app', 'path: thesis')), expect: { refusal: PREDATES } },
  { name: 'rPackage is a word, not a block', spec: spec(['case: retrofit', 'rPackage: janepkg', ...PACKAGE]), expect: { refusal: PREDATES } },

  // ── Any other book folder: nothing builds it ──────────────────────────────
  ...['book', 'thesis/', 'raw/private', '/thesis', '../thesis', '\\thesis', 'the\tsis', 'the sis', "author's-book", '"my #1 book"', 'null', ''].map(
    (path) => ({ name: `app: path ${JSON.stringify(path)}`, spec: noR(home('repo: app', `path: ${path}`)), expect: { refusal: UNSUPPORTED } }),
  ),
  { name: 'package: path book', spec: newPackage(rPackage(), home('repo: package', 'path: book')), expect: { refusal: UNSUPPORTED } },
  { name: 'package: path thesis', spec: newPackage(rPackage(), home('repo: package', 'path: thesis')), expect: { refusal: UNSUPPORTED } },
  { name: 'referenced: path book', spec: referenced(home('repo: referenced', 'path: book')), expect: { refusal: UNSUPPORTED } },

  // ── The package folder: only packages/r-packages/<name>, as the hub writes it
  ...[
    'raw/private',
    'raw',
    'raw/janepkg',
    './raw/private',
    '././raw/private',
    '../raw/private',
    'packages/r-packages/../../raw',
    '/abs/pkg',
    'vendor/janepkg',
    'packages/r-packages/',
    'packages/r-packages/.',
    'packages/r-packages/..',
    'packages/r-packages/a/b',
    'packages//r-packages/janepkg',
    'packages\\r-packages\\janepkg',
    'packages/r-packages/jane pkg',
    'packages/r-packages/pkg x',
    '"raw/private"',
    "'raw/private'",
    'false',
  ].map((submodulePath) => ({
    name: `package folder ${JSON.stringify(submodulePath)}`,
    spec: newPackage(rPackage(submodulePath)),
    expect: { refusal: UNSUPPORTED },
  })),
  { name: 'no submodulePath and a name that climbs out', spec: newPackage(rPackage(null, '../../raw')), expect: { refusal: UNSUPPORTED } },
];
