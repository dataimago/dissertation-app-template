// Run: npm test. What the orientation hook (.claude/hooks/orient.sh) does with
// the book folder once tools/book-home.mjs has named it. Which folder is named
// for which spec is the shared table's business (tools/book-home.test.mjs runs
// the hook against every row); here: the chapters line, and a machine where
// the command cannot run.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { FIXTURES } from './book-home.fixtures.mjs';
import { REPO, orient, lineOf } from './orient-harness.mjs';

const row = (name) => FIXTURES.find((f) => f.name === name).spec;
const NOT_RUN = readFileSync(join(REPO, 'src', 'copy', 'book-home-not-run.txt'), 'utf8').trim();

test('the app repository: its chapters are named when they exist', () => {
  const out = orient(row('no R package: thesis/ here'), { dirs: ['thesis/chapters'] });
  assert.equal(lineOf(out, '## Book'), '## Book: thesis/');
  assert.match(lineOf(out, 'derivative chapters'), /derivative chapters: thesis\/chapters$/);
});

test('a new R package: the package book, even with a stray thesis/chapters', () => {
  const out = orient(row('a new R package: its ui/www/'), {
    dirs: ['thesis/chapters', 'packages/r-packages/janepkg/ui/www/chapters'],
  });
  assert.match(lineOf(out, 'derivative chapters'), /derivative chapters: packages\/r-packages\/janepkg\/ui\/www\/chapters$/);
});

test('an existing package linked: thesis/ here, never the package', () => {
  const out = orient(row('an existing R package linked: thesis/ here, never the package'), {
    dirs: ['packages/r-packages/janepkg/ui/www/chapters'],
  });
  assert.equal(lineOf(out, '## Book'), '## Book: thesis/');
  assert.match(lineOf(out, 'derivative chapters'), /not yet created in thesis\/chapters\/ \(run \/import-manuscript\)/);
});

test('no locked manuscript: the book is named and no chapters line is printed', () => {
  const out = orient(row('no R package: thesis/ here'), { locked: false });
  assert.equal(lineOf(out, '## Book'), '## Book: thesis/');
  assert.equal(lineOf(out, 'derivative chapters'), '');
});

test('no dataimago-spec.yaml: the old-spec message, and no folder named', () => {
  const out = orient(null, { dirs: ['thesis/chapters'] });
  assert.match(lineOf(out, '## Book'), /set up before the dissertation\.ai beta/);
  assert.equal(lineOf(out, 'derivative chapters'), '');
});

// A machine without Node.js, or with one too old to run the command: the hook
// says the command did not run and names no folder. It never falls back to a
// reading of its own.
test('the command cannot run: the hook says so and names no folder', () => {
  const bin = mkdtempSync(join(tmpdir(), 'no-node-'));
  try {
    for (const [script, label] of [
      ['#!/bin/sh\nexit 127\n', 'node is missing'],
      ['#!/bin/sh\necho "SyntaxError: Unexpected token" >&2\nexit 1\n', 'node is too old'],
      ['#!/bin/sh\necho "book folder: raw/private"\nexit 3\n', 'node fails after printing'],
    ]) {
      writeFileSync(join(bin, 'node'), script);
      chmodSync(join(bin, 'node'), 0o755);
      const out = orient(row('no R package: thesis/ here'), {
        dirs: ['thesis/chapters'],
        env: { PATH: `${bin}${delimiter}${process.env.PATH}` },
      });
      assert.equal(lineOf(out, '## Book'), `## Book: ${NOT_RUN}`, label);
      assert.equal(lineOf(out, 'derivative chapters'), '', label);
      assert.doesNotMatch(out, /raw\/private/, label);
    }
  } finally {
    rmSync(bin, { recursive: true, force: true });
  }
});

// What a lock means for the chapters, said once and in the same words wherever
// the template speaks of it. It agrees with the raw/manuscript/LOCKED.md
// dissertation.ai writes: the originals stay as they are, and a revision the
// author asks for goes in the derived chapters, which become version 1.1.
const LOCKED_WORDS = 'The original files of version 1.0, under `raw/manuscript/` or in a referenced repository, are never edited; in the chapters `/import-manuscript` derives from them (the `.qmd` files in the folder on the `chapters:` line of `node tools/book-home.mjs`), an AI assistant does not rewrite or "improve" the text on its own initiative, but a revision the author asks for is made there, written only after they have seen the new wording and said yes, and changes the line `version: "1.0"` at the top of each revised chapter to `version: "1.1"`; where this sentence and `raw/manuscript/LOCKED.md` differ, `LOCKED.md` governs.';

const SPEAKS_OF_THE_LOCK = [
  'AGENTS.md',
  'KNOWLEDGE.md',
  '.claude/skills/thesis-build/SKILL.md',
  '.claude/agents/thesis-build-agent.md',
];

const flat = (f) => readFileSync(join(REPO, f), 'utf8').replace(/\s+/g, ' ');

for (const file of SPEAKS_OF_THE_LOCK) {
  test(`${file} says what a lock means for the chapters`, () => {
    assert.ok(flat(file).includes(LOCKED_WORDS), `${file} does not say: ${LOCKED_WORDS}`);
    // the words it replaced, which refused the revision the lock invites
    assert.doesNotMatch(flat(file), /never rewrite the text|or "improve" it\b/, file);
  });
}

test('a locked manuscript: the hook says what the lock means for the chapters', () => {
  const out = orient(row('no R package: thesis/ here'), { dirs: ['thesis/chapters'] });
  assert.equal(lineOf(out, 'are never edited').trim(), LOCKED_WORDS);
});

test('no locked manuscript: the hook says nothing about a lock', () => {
  const out = orient(row('no R package: thesis/ here'), { locked: false });
  assert.equal(lineOf(out, 'are never edited'), '');
});

// Review round 1: a build repair is not a revision (it moves no version line),
// and the manual's closing line does not forbid the revision it just allowed.
test('the build skill and its agent: a build fix is not a revision', () => {
  for (const file of ['.claude/skills/thesis-build/SKILL.md', '.claude/agents/thesis-build-agent.md']) {
    assert.ok(flat(file).includes('fix the build without changing the text; a build fix is not a revision.'), file);
  }
});

test('AGENTS.md forbids replacing the work only on the assistant\'s own initiative', () => {
  assert.ok(flat('AGENTS.md').includes('this one also forbids replacing the work on your own initiative.)'));
});

// Review round 2: the literature agent writes wiki/, so it is given no rule for
// revising chapters.
test('the literature agent keeps to summarize-and-cite', () => {
  assert.ok(flat('.claude/agents/literature-synthesizer.md').includes('summarize and cite it; never rewrite it.'));
});

// Review round 3. The author's own guides say the same rule in the author's
// words, not the assistant's procedure; and the manual and the hook, which an
// assistant meets before any build skill, say a build fix is not a revision.
const AUTHOR_WORDS = 'Your original files are never changed. In the chapters made from them, your AI assistant does not reword anything on its own, and does not change wording to make the PDF build. A change of wording you ask for is written only after you have seen it and said yes, and that chapter is then marked version 1.1.';

for (const file of ['README.md', 'raw/README.md']) {
  test(`${file} says what a lock means in the author's words`, () => {
    assert.ok(flat(file).includes(AUTHOR_WORDS), `${file} does not say: ${AUTHOR_WORDS}`);
    assert.ok(!flat(file).includes(LOCKED_WORDS), `${file} carries the assistant's sentence`);
    assert.doesNotMatch(flat(file), /never rewrite the text|or "improve" it\b/, file);
  });
}

const BUILD_FIX_WORDS = 'A build fix is not a revision: fixing the build changes no wording in a chapter and no `version:` line.';

test('AGENTS.md and the hook say a build fix is not a revision', () => {
  assert.ok(flat('AGENTS.md').includes(BUILD_FIX_WORDS), 'AGENTS.md');
  const out = orient(row('no R package: thesis/ here'), { dirs: ['thesis/chapters'] });
  assert.equal(lineOf(out, 'A build fix is not a revision').trim(), BUILD_FIX_WORDS);
});
