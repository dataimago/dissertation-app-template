// Run: npm test. The tests' throwaway repositories must not depend on what
// /ingest or the author changes in this repository: raw/MANIFEST.md (rewritten
// by every /ingest), raw/.ingestignore (the author's to extend), wiki/ and
// dataimago-spec.yaml. Generated repositories run `npm test` in CI, so a
// fixture that copied the live manifest turned every author's CI red after
// their first ingest. This test runs the two suites that build such
// repositories in a copy of this repository made to look like an author's
// after /ingest. Everything in it is invented; nothing touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PRISTINE } from './ingest.fixtures.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', '.git', '.next']);

/** What an author's repository holds after a real /ingest: invented, but of the shape the skill writes. */
const AFTER_INGEST = {
  'raw/MANIFEST.md': `# raw/ manifest

Status: ingested
Last ingest: 2026-12-03

| Item (as you brought it) | Classified as | Now at | Kept in git? | Why |
|---|---|---|---|---|
| raw/inbox/analysis.do | code | raw/code/analysis.do | yes | a Stata do-file |
| raw/inbox/analysis.log | code | raw/code/analysis.log | no: git ignores .log files | its log |
| raw/inbox/prospectus.md | drafts | raw/drafts/prospectus.md | yes | the author's prospectus |
`,
  'raw/code/analysis.do': '* invented\n',
  'raw/code/analysis.log': 'invented\n',
  'raw/drafts/prospectus.md': '# invented\n',
  'raw/inventory/corpus-inventory.yaml': 'metadata: {name: invented}\n',
  'wiki/sources/prospectus.md': '---\ntitle: prospectus\nsources: [raw/drafts/prospectus.md]\ngenerator: dissertation-app-template/ingest\n---\n',
  'wiki/index.md': '---\ntitle: index\n---\nStatus: ingested 2026-12-03\n',
};

test("the suites' throwaway repositories do not read what /ingest or the author changed here", () => {
  const root = mkdtempSync(join(tmpdir(), 'ingest-fixtures-'));
  try {
    cpSync(REPO, root, { recursive: true, filter: (src) => !SKIP.has(basename(src)) });
    for (const [rel, text] of Object.entries(AFTER_INGEST)) {
      mkdirSync(dirname(join(root, rel)), { recursive: true });
      writeFileSync(join(root, rel), text);
    }
    // the author's own ignore lines, and a spec of their own
    appendFileSync(join(root, 'raw', '.ingestignore'), 'code/**\ndrafts/**\n**/*.md\n');
    writeFileSync(join(root, 'dataimago-spec.yaml'), 'apiVersion: invented\n');
    // NODE_TEST_CONTEXT would make the child report to this run and exit 0 whatever it found
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const r = spawnSync(process.execPath, ['--test', 'tools/ingest-check.test.mjs', 'tools/ingest-sources.test.mjs'], { cwd: root, encoding: 'utf8', env });
    assert.match(r.stdout, /ℹ pass [1-9]/, r.stdout + r.stderr);
    assert.equal(r.status, 0, (r.stdout + r.stderr).split('\n').filter((l) => /^✖|AssertionError|ℹ (pass|fail)/.test(l)).join('\n'));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test('the pristine files the fixtures write are the ones this template ships (checked in the template repository only)', (t) => {
  const origin = spawnSync('git', ['remote', 'get-url', 'origin'], { cwd: REPO, encoding: 'utf8' }).stdout ?? '';
  const inTemplate = process.env.GITHUB_REPOSITORY === 'dataimago/dissertation-app-template' || /dataimago\/dissertation-app-template(\.git)?\s*$/.test(origin);
  if (!inTemplate) return t.skip('an author\'s repository: its raw/ files are theirs and /ingest\'s to change');
  for (const rel of ['raw/MANIFEST.md', 'raw/.ingestignore']) {
    assert.equal(readFileSync(join(REPO, rel), 'utf8'), PRISTINE[rel], `${rel} differs from the fixtures' copy in tools/ingest.fixtures.mjs`);
  }
});
