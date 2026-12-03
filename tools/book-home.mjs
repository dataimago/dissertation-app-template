#!/usr/bin/env node
// Where the thesis book lives: the one answer for this repository.
//
//   node tools/book-home.mjs
//
// prints the book folder, or one line saying why none is named. Everything
// that needs the folder asks here and uses what is printed: the session-start
// hook (.claude/hooks/orient.sh), the landing page (src/app/page.tsx, which
// imports bookHome below), the skills and AGENTS.md. Nothing else reads
// `source` in dataimago-spec.yaml to find the chapters, joins a path from its
// fields, or reads `source.case`.
//
// A folder is named (exit 0):
//
//   book folder: packages/r-packages/janepkg/ui/www
//   chapters: packages/r-packages/janepkg/ui/www/chapters
//   home: package
//   package folder: packages/r-packages/janepkg
//
// `home` is `app` (this repository's thesis/: no R package, or an existing one
// the author linked, which is never written in), `package` (the new R package
// dissertation.ai created; `package folder` is its submodule, a repository of
// its own) or `referenced` (the author's existing whole-dissertation
// repository holds the manuscript; its working chapters, once imported, are
// thesis/ here). `package folder` is printed for `home: package` only.
//
// With `home: app` and an existing R package linked, one more line names it:
//
//   linked package: packages/r-packages/janepkg
//
// It is there to be read (/ingest reads it, through tools/ingest-sources.mjs)
// and is never a place to write: the book is still thesis/ here. It is printed
// only for a folder of the one built form, packages/r-packages/<name>; any
// other path names no linked package and changes nothing else.
//
// No folder is named (exit 1):
//
//   no book folder: <the message for the author, from src/copy/>
//
// The rule (the maintainer's decision, 2026-11-25): dissertation.ai writes the
// book only where it created the repository and says so in one field,
// `source.quartoHome`. Support only what is built: thesis/ here (this
// repository's build-thesis.yml) and ui/www/ in a new R package at exactly
// packages/r-packages/<name> (the package's own build). Any other folder, even
// one the schema allows, gets src/copy/unsupported-book-folder.txt. A spec
// from before the beta (no such field, or the old source.rPackage.quartoRoot),
// one whose field does not fit the rest of `source`, and one written in a form
// this file does not read all get src/copy/predates-beta.txt. Never a guess.
//
// No dependency: Node alone, so the hook and CI's landing-links job run it in
// a fresh clone before any `npm install`. That is why it reads the `source`
// block itself instead of using a YAML library: it reads the block form the
// hub writes (`key: value` lines, nested by indent, plain or quoted values,
// comments) and refuses anything else (flow style, anchors, tags, block
// scalars, a repeated key), because a second reader of the same file is how
// the page, the hook and the manuals came to disagree.
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The field of `source` that says where the book is. Defined here only. */
export const HOME_FIELD = 'quartoHome';

/** The two book folders anything builds. */
export const BOOK_FOLDER = { app: 'thesis', package: 'ui/www' };

/** The copy file (in src/copy/) for each reason no folder is named. */
export const REFUSAL_FILE = {
  'predates-beta': 'predates-beta.txt',
  'unsupported-book-folder': 'unsupported-book-folder.txt',
};

/**
 * The one form of package folder that is built: `packages/r-packages/<name>`,
 * as the hub writes `source.rPackage.submodulePath`, with one segment of the
 * characters a package or repository name allows (never `.` or `..`).
 */
const PACKAGE_ROOT = /^packages\/r-packages\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/;

/**
 * @typedef {{ status: 'ok' | 'referenced', home: 'app' | 'package' | 'referenced',
 *   inPackage: boolean, bookFolder: string, chapters: string, pathInRepo: string,
 *   packageFolder: string | null, linkedPackage: string | null,
 *   linkedElsewhere: boolean }} NamedHome
 *   `bookFolder` holds `_quarto.yml`, from this repository's root; `pathInRepo`
 *   is the same folder inside the repository that holds it (what that
 *   repository's build watches); `packageFolder` is the submodule, for
 *   `home: package` only; `linkedPackage` is an existing package the author
 *   linked, for `home: app` only, to be read and never written in.
 *   `linkedElsewhere` is true when the spec links an existing package at a
 *   folder that is not packages/r-packages/<name>: no package is named, and
 *   /ingest says why (tools/ingest-sources.mjs); nothing prints the path.
 * @typedef {{ status: 'predates-beta' | 'unsupported-book-folder' }} Refusal
 * @typedef {NamedHome | Refusal} BookHome
 */

/** @type {Refusal} */
const PREDATES = { status: 'predates-beta' };
/** @type {Refusal} */
const UNSUPPORTED = { status: 'unsupported-book-folder' };

const UNREADABLE = Symbol('unreadable');
// The `s` flag: a line is everything up to its newline, so `.` must match a
// U+2028 inside a value too (a value holding one is compared, never cut).
const KEY = /^([A-Za-z0-9_-]+)[ \t]*:(.*)$/s;
/** The blocks of `source` that are read, and the keys read in each. */
const READ = {
  [HOME_FIELD]: ['repo', 'path'],
  rPackage: ['name', 'submodulePath', 'quartoRoot'],
  referencedRepo: [],
};

/**
 * The value after `key:` as YAML reads it: a string, null (nothing, `null`,
 * `~`), or UNREADABLE for any form this file does not read.
 */
function scalar(rest) {
  if (rest !== '' && !/^[ \t]/.test(rest)) return UNREADABLE;
  const s = rest.trim();
  if (s === '' || s.startsWith('#')) return null;
  if (s.startsWith('"')) {
    const m = /^"((?:[^"\\]|\\.)*)"(?:[ \t]+#.*)?$/s.exec(s);
    if (!m) return UNREADABLE;
    try {
      return JSON.parse(`"${m[1]}"`);
    } catch {
      return UNREADABLE;
    }
  }
  if (s.startsWith("'")) {
    const m = /^'((?:[^']|'')*)'(?:[ \t]+#.*)?$/s.exec(s);
    return m ? m[1].replace(/''/g, "'") : UNREADABLE;
  }
  const plain = s.replace(/[ \t]+#.*$/s, '');
  if (/^[[\]{},&*!|>%@`]/.test(plain) || /^[-?:]([ \t]|$)/.test(plain)) return UNREADABLE;
  if (/:([ \t]|$)/.test(plain)) return UNREADABLE;
  if (/^(null|Null|NULL|~)$/.test(plain)) return null;
  return plain;
}

/**
 * The three blocks of `source` that say where the book is, from the spec's
 * text. Each is undefined (absent), null, or a map of its keys. UNREADABLE if
 * the block is in a form this file does not read.
 */
function readSource(text) {
  const lines = text.replace(/^﻿/, '').split('\n').map((l) => l.replace(/\r$/, ''));
  const starts = [];
  lines.forEach((line, i) => {
    if (/^(source|"source"|'source')[ \t]*:/.test(line)) starts.push(i);
  });
  if (starts.length === 0) return {};
  if (starts.length > 1) return UNREADABLE;
  const first = KEY.exec(lines[starts[0]]);
  if (!first || scalar(first[2]) !== null) return UNREADABLE;

  /** @type {Record<string, any>} */
  const blocks = {};
  let indent1 = -1;
  let section = '';
  let indent2 = -1;
  let child = '';
  for (let i = starts[0] + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (/^[ \t]*(#.*)?$/s.test(line)) continue;
    if (/^[^ \t]/.test(line)) break;
    const lead = /^[ \t]*/.exec(line)[0];
    if (lead.includes('\t')) return UNREADABLE;
    const indent = lead.length;
    const body = line.slice(indent);
    if (indent1 < 0) indent1 = indent;
    if (indent < indent1) return UNREADABLE;
    if (indent === indent1) {
      const m = KEY.exec(body);
      if (!m) return UNREADABLE;
      section = m[1];
      indent2 = -1;
      child = '';
      if (!(section in READ)) continue;
      if (section in blocks) return UNREADABLE;
      const value = scalar(m[2]);
      // A block we read is a map or null; a word in its place is not read.
      if (value !== null) return UNREADABLE;
      blocks[section] = null;
      continue;
    }
    if (!(section in READ)) continue;
    if (indent2 < 0) indent2 = indent;
    if (indent < indent2) return UNREADABLE;
    if (indent > indent2) {
      // Deeper lines belong to the key above: fine under a key we do not
      // read, a continued or nested value under one we do.
      if (READ[section].includes(child)) return UNREADABLE;
      continue;
    }
    const m = KEY.exec(body);
    if (!m) return UNREADABLE;
    child = m[1];
    const map = blocks[section] ?? (blocks[section] = {});
    if (child in map) return UNREADABLE;
    if (!READ[section].includes(child)) {
      map[child] = undefined;
      continue;
    }
    const value = scalar(m[2]);
    if (value === UNREADABLE) return UNREADABLE;
    map[child] = value;
  }
  return blocks;
}

/**
 * The folder of an R package as `source.rPackage` gives it: `submodulePath`,
 * or packages/r-packages/<name> when that is unset (absent, null, ~ or
 * empty). Null when it is not of the one built form.
 * @param {Record<string, any>} pkg
 * @returns {string | null}
 */
function packageRoot(pkg) {
  const root = pkg.submodulePath ? pkg.submodulePath : `packages/r-packages/${pkg.name}`;
  return PACKAGE_ROOT.test(root) ? root : null;
}

/**
 * @param {'app' | 'package' | 'referenced'} home
 * @param {string} bookFolder
 * @param {string | null} packageFolder
 * @param {string | null} [linkedPackage]
 * @param {boolean} [linkedElsewhere]
 * @returns {NamedHome}
 */
function at(home, bookFolder, packageFolder, linkedPackage = null, linkedElsewhere = false) {
  return {
    status: home === 'referenced' ? 'referenced' : 'ok',
    home,
    inPackage: home === 'package',
    bookFolder,
    chapters: `${bookFolder}/chapters`,
    pathInRepo: home === 'package' ? BOOK_FOLDER.package : BOOK_FOLDER.app,
    packageFolder,
    linkedPackage,
    linkedElsewhere,
  };
}

/**
 * Where the book is, from the text of dataimago-spec.yaml.
 * @param {string} specText
 * @returns {BookHome}
 */
export function bookHome(specText) {
  const source = readSource(String(specText));
  if (source === UNREADABLE) return PREDATES;
  const home = source[HOME_FIELD];
  const pkg = source.rPackage;
  const referenced = source.referencedRepo;
  if (!home || (pkg && 'quartoRoot' in pkg)) return PREDATES;
  if (referenced && home.repo !== 'referenced') return PREDATES;
  // Compared as written: a path left out is the default the schema fills in.
  const pathIs = (folder) => !('path' in home) || home.path === folder;
  switch (home.repo) {
    case 'app': {
      if (!pathIs(BOOK_FOLDER.app)) return UNSUPPORTED;
      // An existing package linked: named to be read, at the built form only.
      const linked = Boolean(pkg && (pkg.name || pkg.submodulePath));
      const linkedPackage = linked ? packageRoot(pkg) : null;
      return at('app', BOOK_FOLDER.app, null, linkedPackage, linked && !linkedPackage);
    }
    case 'package': {
      if (!pkg || (!pkg.name && !pkg.submodulePath)) return PREDATES;
      if (!pathIs(BOOK_FOLDER.package)) return UNSUPPORTED;
      const root = packageRoot(pkg);
      if (!root) return UNSUPPORTED;
      return at('package', `${root}/${BOOK_FOLDER.package}`, root);
    }
    case 'referenced':
      if (!referenced || pkg) return PREDATES;
      return pathIs(BOOK_FOLDER.app) ? at('referenced', BOOK_FOLDER.app, null) : UNSUPPORTED;
    default:
      return PREDATES;
  }
}

/**
 * What the command prints for a spec, and its exit code. `root` is the
 * repository's root, where src/copy/ holds the messages.
 * @param {string} specText
 * @param {string} root
 * @returns {{ code: number, lines: string[] }}
 */
export function report(specText, root) {
  const home = bookHome(specText);
  if (home.status === 'ok' || home.status === 'referenced') {
    const lines = [`book folder: ${home.bookFolder}`, `chapters: ${home.chapters}`, `home: ${home.home}`];
    if (home.packageFolder) lines.push(`package folder: ${home.packageFolder}`);
    if (home.linkedPackage) lines.push(`linked package: ${home.linkedPackage}`);
    return { code: 0, lines };
  }
  const message = readFileSync(join(root, 'src', 'copy', REFUSAL_FILE[home.status]), 'utf8').trim();
  return { code: 1, lines: [`no book folder: ${message}`] };
}

// Run as a command: `node tools/book-home.mjs [path to a spec]`. The spec is
// this repository's dataimago-spec.yaml unless a path is given (the tests).
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  let text = '';
  try {
    text = readFileSync(process.argv[2] ?? join(root, 'dataimago-spec.yaml'), 'utf8');
  } catch {
    // No spec to read says nothing about where the book is: the old-spec message.
  }
  const { code, lines } = report(text, root);
  process.stdout.write(`${lines.join('\n')}\n`);
  process.exitCode = code;
}
