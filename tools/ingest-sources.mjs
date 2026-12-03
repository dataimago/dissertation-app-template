#!/usr/bin/env node
// What /ingest may read beyond raw/: the author's R package and the
// generator's pages. Run from the repository root:
//
//   node tools/ingest-sources.mjs
//
// It prints, always with exit 0:
//
//   package: packages/r-packages/janepkg (read in place; /ingest never changes it)
//     packages/r-packages/janepkg/DESCRIPTION
//     packages/r-packages/janepkg/man/fit_model.Rd
//     …
//   generated: wiki/generated/ (dataimago::ai()'s pages: read them and propose around them; /ingest never writes there)
//     wiki/generated/janepkg/index.md
//     …
//   not yours to edit: wiki/notes/x.md (generator: dataimago-rpkg)
//
// or, where there is nothing to read, one line that says why:
//
//   package: none: <a message from src/copy/>
//   package: none (<folder>): <a message from src/copy/>
//   generated: none: <a message from src/copy/>   (no folder, or a folder with no pages)
//
// The package is the one tools/book-home.mjs names, on its `package folder:`
// line (the new R package dissertation.ai made) or its `linked package:` line
// (an existing package the author linked); nothing here reads the spec's
// fields. What is read in it, and the border /ingest keeps, are in
// tools/ingest-border.mjs.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bookHome, REFUSAL_FILE } from './book-home.mjs';
import { GENERATED, foreignPages, generatedFiles, packageFiles } from './ingest-border.mjs';

const root = process.cwd();
const message = (name) => readFileSync(join(root, 'src', 'copy', name), 'utf8').trim();

let specText = '';
try {
  specText = readFileSync(join(root, 'dataimago-spec.yaml'), 'utf8');
} catch {
  // No spec says nothing about a package: book-home's old-spec message.
}
const home = bookHome(specText);
const out = [];
let packageListed = false;

if (home.status !== 'ok' && home.status !== 'referenced') {
  out.push(`package: none: ${message(REFUSAL_FILE[home.status])}`);
} else {
  const folder = home.packageFolder ?? home.linkedPackage;
  if (!folder) {
    // A referenced whole-dissertation repository is still read in place (the skill's step 0).
    // A package linked outside packages/r-packages/<name> is not read, and its path is not repeated.
    const why = home.home === 'referenced' ? 'ingest-referenced-no-package.txt' : home.linkedElsewhere ? 'ingest-package-not-at-built-path.txt' : 'ingest-no-package.txt';
    out.push(`package: none: ${message(why)}`);
  } else {
    const pkg = packageFiles(root, folder);
    if (pkg.status === 'ok') {
      packageListed = true;
      out.push(`package: ${folder} (read in place; /ingest never changes it)`, ...pkg.files.map((f) => `  ${f}`));
    } else {
      const copy = pkg.status === 'not-checked-out' ? 'ingest-package-not-checked-out.txt' : 'ingest-not-an-r-package.txt';
      out.push(`package: none (${folder}): ${message(copy)}`);
    }
  }
}

const generated = generatedFiles(root);
if (generated && generated.length) {
  out.push(`generated: ${GENERATED}/ (dataimago::ai()'s pages: read them and propose around them; /ingest never writes there)`, ...generated.map((f) => `  ${f}`));
} else if (generated) {
  // The folder is there and holds no page: not the same as no folder.
  out.push(`generated: none: ${message('ingest-generated-empty.txt')}`);
} else {
  // "Read the package's own files instead" only when the tool listed them.
  out.push(`generated: none: ${message(packageListed ? 'ingest-no-generated-pages-package.txt' : 'ingest-no-generated-pages.txt')}`);
}
for (const { path, generator } of foreignPages(root)) out.push(`not yours to edit: ${path} (generator: ${generator})`);

process.stdout.write(`${out.join('\n')}\n`);
