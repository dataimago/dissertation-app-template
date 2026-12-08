// Runs the session-start hook (.claude/hooks/orient.sh) on a throwaway copy of
// the files it needs, in the system temp folder. Shared by the tests; nothing
// touches the network.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');

const HOOK_FILES = [
  '.claude/hooks/orient.sh',
  'tools/book-home.mjs',
  'src/copy/predates-beta.txt',
  'src/copy/unsupported-book-folder.txt',
  'src/copy/book-home-not-run.txt',
  'src/copy/locked-chapters.txt',
  'src/copy/locked-build-fix.txt',
];

/**
 * Run the hook in a fresh repo with the given spec text, folders and files.
 * `env` is added to the environment (a PATH without Node, say).
 */
export function orient(spec, { dirs = [], files = [], locked = true, env = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'orient-'));
  try {
    for (const f of HOOK_FILES) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      cpSync(join(REPO, f), join(root, f));
    }
    if (locked) {
      mkdirSync(join(root, 'raw', 'manuscript'), { recursive: true });
      writeFileSync(join(root, 'raw', 'manuscript', 'LOCKED.md'), 'locked\n');
    }
    if (spec !== null) writeFileSync(join(root, 'dataimago-spec.yaml'), spec);
    for (const d of dirs) mkdirSync(join(root, d), { recursive: true });
    for (const f of files) {
      mkdirSync(dirname(join(root, f)), { recursive: true });
      writeFileSync(join(root, f), '');
    }
    return execFileSync('bash', [join(root, '.claude', 'hooks', 'orient.sh')], {
      encoding: 'utf8',
      env: { ...process.env, ...env },
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export const lineOf = (out, marker) => out.split('\n').find((l) => l.includes(marker)) ?? '';
