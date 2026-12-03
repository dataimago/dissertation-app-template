// Run: npm test. One table (tools/book-home.fixtures.mjs), three readers:
//   the command      node tools/book-home.mjs            (what the skills run)
//   the hook         .claude/hooks/orient.sh             (session start)
//   the landing page src/app/page.tsx, through bookHome  (the same module)
// Each must name the same folder, or give the same message, for every row.
// There is one implementation (tools/book-home.mjs): the hook runs it and the
// page imports it, so the table is the proof that nothing is left that reads
// the spec its own way. The last tests hold the skills and manuals to that:
// they say to run the command, and none joins a path from a spec field.
// Nothing here touches the network; the hook runs on throwaway copies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bookHome, REFUSAL_FILE, HOME_FIELD } from './book-home.mjs';
import { FIXTURES, PREDATES, UNSUPPORTED } from './book-home.fixtures.mjs';
import { REPO, orient, lineOf } from './orient-harness.mjs';

const copy = (name) => readFileSync(join(REPO, 'src', 'copy', name), 'utf8').trim();
const MESSAGE = { [PREDATES]: copy('predates-beta.txt'), [UNSUPPORTED]: copy('unsupported-book-folder.txt') };

test('the table covers what the work item names', () => {
  const names = FIXTURES.map((f) => f.name).join('\n');
  for (const needed of ['no R package', 'existing R package linked', 'linked: package folder', 'a new R package', 'referenced', 'old spec', 'mismatch', 'raw/private', 'CRLF']) {
    assert.ok(names.includes(needed), needed);
  }
  assert.equal(new Set(FIXTURES.map((f) => f.name)).size, FIXTURES.length, 'row names are unique');
  assert.deepEqual(Object.keys(REFUSAL_FILE).sort(), [PREDATES, UNSUPPORTED].sort());
});

test('the command: node tools/book-home.mjs answers every row', () => {
  const dir = mkdtempSync(join(tmpdir(), 'book-home-'));
  try {
    for (const { name, spec, expect } of FIXTURES) {
      const file = join(dir, 'spec.yaml');
      writeFileSync(file, spec);
      const run = spawnSync(process.execPath, [join(REPO, 'tools', 'book-home.mjs'), file], { encoding: 'utf8' });
      assert.equal(run.stderr, '', name);
      if (expect.refusal) {
        assert.equal(run.status, 1, name);
        assert.equal(run.stdout, `no book folder: ${MESSAGE[expect.refusal]}\n`, name);
      } else {
        assert.equal(run.status, 0, name);
        const lines = [`book folder: ${expect.book}`, `chapters: ${expect.book}/chapters`, `home: ${expect.home}`];
        if (expect.packageFolder) lines.push(`package folder: ${expect.packageFolder}`);
        if (expect.linkedPackage) lines.push(`linked package: ${expect.linkedPackage}`);
        assert.equal(run.stdout, `${lines.join('\n')}\n`, name);
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the landing page: bookHome answers every row', () => {
  for (const { name, spec, expect } of FIXTURES) {
    const home = bookHome(spec);
    if (expect.refusal) {
      assert.deepEqual(home, { status: expect.refusal }, name);
      assert.equal(copy(REFUSAL_FILE[home.status]), MESSAGE[expect.refusal], name);
    } else {
      assert.deepEqual(
        home,
        {
          status: expect.home === 'referenced' ? 'referenced' : 'ok',
          home: expect.home,
          inPackage: expect.home === 'package',
          bookFolder: expect.book,
          chapters: `${expect.book}/chapters`,
          pathInRepo: expect.home === 'package' ? 'ui/www' : 'thesis',
          packageFolder: expect.packageFolder ?? null,
          linkedPackage: expect.linkedPackage ?? null,
          linkedElsewhere: expect.linkedElsewhere ?? false,
        },
        name,
      );
    }
  }
});

test('the hook: orient.sh answers every row', () => {
  for (const { name, spec, expect } of FIXTURES) {
    // Folders that a wrong answer would find: a stray thesis/, raw/private/.
    const out = orient(spec, { dirs: ['thesis/chapters', 'raw/private/chapters', 'raw/private/ui/www/chapters'] });
    const book = lineOf(out, '## Book');
    assert.doesNotMatch(out, /RAN-IT|\r/, name);
    if (expect.refusal) {
      assert.equal(book, `## Book: ${MESSAGE[expect.refusal]}`, name);
      assert.equal(lineOf(out, 'derivative chapters'), '', name);
    } else {
      const note = expect.home === 'referenced' ? 'the referenced repository holds the manuscript; its working chapters, once imported, are in ' : '';
      assert.equal(book, `## Book: ${note}${expect.book}/`, name);
      assert.ok(lineOf(out, 'derivative chapters').includes(`${expect.book}/chapters`), name);
    }
  }
});

// ── Nothing else reads the spec for the book ────────────────────────────────
const read = (path) => readFileSync(join(REPO, path), 'utf8');
const SKILLS = readdirSync(join(REPO, '.claude', 'skills')).map((name) => `.claude/skills/${name}/SKILL.md`);
const AGENTS = readdirSync(join(REPO, '.claude', 'agents')).map((name) => `.claude/agents/${name}`);
const COMMAND = 'node tools/book-home.mjs';

test('the page and the hook hold no reader of their own', () => {
  const page = read('src/app/page.tsx');
  assert.match(page, /import \{ bookHome, REFUSAL_FILE \} from '\.\.\/\.\.\/tools\/book-home\.mjs';/);
  assert.match(page, /bookHome\(specText\)/);
  const hook = read('.claude/hooks/orient.sh');
  assert.ok(hook.includes(COMMAND));
  assert.doesNotMatch(hook, /awk/);
  // No field that places the book is named in the page, the app's code or the hook.
  const src = readdirSync(join(REPO, 'src'), { recursive: true })
    .map(String)
    .filter((f) => /\.(ts|tsx|js|mjs)$/.test(f))
    .map((f) => [`src/${f}`, read(`src/${f}`)]);
  for (const [path, text] of [...src, ['.claude/hooks/orient.sh', hook]]) {
    for (const field of [HOME_FIELD, 'submodulePath', 'quartoRoot', 'referencedRepo', 'source.case']) {
      assert.ok(!text.includes(field), `${path} names ${field}`);
    }
  }
});

test('every skill, agent brief and manual that works on the book says to run the command', () => {
  // The skills with book work, and the agent that builds the thesis.
  for (const path of [
    'AGENTS.md',
    '.claude/skills/import-manuscript/SKILL.md',
    '.claude/skills/thesis-build/SKILL.md',
    '.claude/skills/thesis-format/SKILL.md',
    '.claude/agents/thesis-build-agent.md',
  ]) {
    assert.ok(read(path).includes(COMMAND), `${path} does not say to run ${COMMAND}`);
  }
  // Any other skill or brief that speaks of the book folder must say it too.
  for (const path of [...SKILLS, ...AGENTS]) {
    const text = read(path);
    if (/book folder/i.test(text)) assert.ok(text.includes(COMMAND), `${path} speaks of the book folder without the command`);
  }
});

test('no skill, agent brief or manual builds the book folder from spec fields', () => {
  for (const path of [...SKILLS, ...AGENTS, 'AGENTS.md', 'CLAUDE.md', 'README.md', 'KNOWLEDGE.md']) {
    const text = read(path);
    // submodulePath and quartoRoot are for the command alone; a manual that
    // names either is one step from joining it with a path.
    for (const field of ['submodulePath', 'quartoRoot', 'manuscript-home']) {
      assert.ok(!text.includes(field), `${path} names ${field}`);
    }
  }
  for (const path of [...SKILLS, ...AGENTS]) {
    // A skill takes the home from what the command prints (`home: package`),
    // never from the field (`quartoHome.repo: package`).
    assert.ok(!read(path).includes(HOME_FIELD), `${path} reads ${HOME_FIELD} itself`);
  }
  // AGENTS.md may say which field the command reads; it names it once, as fact.
  assert.equal(read('AGENTS.md').split(HOME_FIELD).length - 1, 1, 'AGENTS.md names the field once');
});
