#!/usr/bin/env node
// Keeps a cross-reference a reference through /import-manuscript.
//
// pandoc, reading LaTeX, writes the number a \ref had in the original, and
// drops \cref, \pageref and others without a word. So:
//
//   node tools/crossrefs.mjs prepare <folder> <main.tex> ...
//       writes to <folder> a copy of each source, with the files its \input,
//       \include, \subfile and \import pull in inside it, every reference and
//       label replaced by a marker pandoc carries through, and
//       <folder>/crossrefs.json
//   node tools/crossrefs.mjs split <folder>/<main.tex> ...
//       writes beside each copy one file per chapter, named as the chapter
//       will be placed (00-front-matter, NN-<slug>, 9N-<slug> for an
//       appendix), and prints their paths
//   node tools/crossrefs.mjs finish [--map <folder>/crossrefs.json] [--report <file>] <file> ...
//       rewrites the converted files: a label goes on its table, figure,
//       equation or heading in Quarto's form, and a reference to it becomes a
//       Quarto cross-reference. Any other reference becomes a visible ??.
//       Prints the "Cross-references" section of the import report, and
//       keeps it in the --report file. Without --map (Word, PDF, Markdown
//       sources) it only reports.
//
// A reference is converted only when its target was seen to get the label. It
// writes nothing under raw/. Needs Node.js only.
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, normalize, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const COPY = Object.fromEntries(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'copy', 'crossrefs.txt'), 'utf8')
    .split('\n').filter(Boolean).map((line) => [line.slice(0, line.indexOf(':')), line.slice(line.indexOf(':') + 2)]),
);

// ── LaTeX: what each label is on ────────────────────────────────────────────
const VERBATIM = 'verbatim\\*?|Verbatim\\*?|lstlisting|minted|alltt|comment';
const EQUATIONS = new Set(['equation', 'align', 'gather', 'multline', 'eqnarray', 'flalign', 'alignat']);
const TABLES = new Set(['table', 'table*', 'sidewaystable', 'longtable', 'wraptable']);
const FIGURES = new Set(['figure', 'figure*', 'sidewaysfigure', 'wrapfigure', 'SCfigure']);
// Environments that only arrange what is inside them.
const ARRANGING = new Set([
  'document', 'center', 'flushleft', 'flushright', 'centering', 'small', 'footnotesize', 'singlespace', 'doublespace', 'spacing',
  'landscape', 'minipage', 'adjustbox', 'threeparttable', 'tabular', 'tabular*', 'tabularx', 'appendices', 'appendix',
  'split', 'aligned', 'gathered', 'cases', 'array', 'matrix', 'pmatrix', 'bmatrix',
]);
// Commands that print nothing where they stand.
const SILENT = /\\(label|index|markboth|markright|addcontentsline|vspace|noindent|nopagebreak|protect)(?![A-Za-z])\*?(\s*\{[^{}]*\})*/g;
const PREFIX = { tbl: 'tbl', fig: 'fig', eq: 'eq', sec: 'sec' };
const REFERENCE = 'crefrange|Crefrange|labelcref|cpageref|autoref|pageref|nameref|subref|eqref|cref|Cref|vref|Vref|ref';

// The source with comments and code listings blanked, position for position.
// One pass from the left, so that whichever of these starts first is the one: a
// \begin{verbatim} in a comment opens nothing, a % in a listing comments nothing.
const HIDDEN = new RegExp(
  [
    '\\\\(?:url|href)\\{[^{}\\n]*\\}', // kept: a % in an address is not a comment
    '\\\\\\\\|\\\\%', // kept: a line break, a printed %
    '\\\\verb\\*?([^A-Za-z\\s*])[^\\n]*?\\1',
    `\\\\begin\\{(${VERBATIM})\\}[\\s\\S]*?\\\\end\\{\\2\\}`,
    '^<<.*>>=[^\\n]*[\\s\\S]*?^@(?![A-Za-z])', // a knitr chunk
    '%[^\\n]*',
  ].join('|'),
  'gm',
);
const visible = (text) => text.replace(HIDDEN, (all) => (/^(\\(url|href)\{|\\\\$|\\%$)/.test(all) ? all : all.replace(/[^\n]/g, ' ')));

// The index of the brace that closes the one at `open`.
function closing(text, open) {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === '{') depth += 1;
    else if (text[i] === '}' && (depth -= 1) === 0) return i;
  }
  return -1;
}

// The brace group of a command's title, past any star and [short form].
function argument(text, from) {
  const lead = /^\*?\s*(\[(?:[^\][]|\[[^\]]*\])*\])?\s*\{/.exec(text.slice(from));
  if (!lead) return null;
  const open = from + lead[0].length - 1;
  const close = closing(text, open);
  return close < 0 ? null : { open, close };
}

function mark(source, state, where) {
  const seen = visible(source);
  const body = seen.indexOf('\\begin{document}');
  // With cleveref loaded, \vref prints the type word as \cref does.
  const cleveref = /\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\])?\s*\{[^}]*\bcleveref\b/.test(seen.slice(0, Math.max(body, 0)));
  const edits = [];
  const stack = [];
  const footnotes = [];
  let heading = null;
  const insert = (at, text) => edits.push({ at, end: at, text });

  const give = (name, target) => {
    if (state.labels[name]?.id) return;
    state.labels[name] = target;
  };
  // One marker and one id for each target; a second label on it is the same.
  const target = (owner, kind, name, at) => {
    if (!owner.target) {
      const slug = name.replace(/^(tab|tbl|table|fig|figure|eq|eqn|equation|sec|section|ssec|subsec|sub|ch|chap|chapter|app|appendix)[:_-]/i, '')
        .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'ref';
      let id = `${PREFIX[kind]}-${slug}`;
      for (let n = 2; state.ids.has(id); n += 1) id = `${PREFIX[kind]}-${slug}-${n}`;
      state.ids.add(id);
      owner.target = { id, kind, marker: `zzlbl${(state.count += 1)}zz`, ...(owner.short ? { short: owner.short } : {}) };
      insert(at, ` ${owner.target.marker} `);
    }
    give(name, owner.target);
  };

  const finishEnvironment = (frame, end) => {
    if (EQUATIONS.has(frame.base)) {
      // rows of the display itself, not of a split or a matrix inside it
      const inner = seen.slice(frame.start, end)
        .replace(/\\begin\{(split|aligned|gathered|cases|array|[pb]?matrix)\}[\s\S]*?\\end\{\1\}/g, (all) => all.replace(/[^\n]/g, ' '));
      const single = ['equation', 'multline'].includes(frame.base);
      const rows = [];
      let from = 0;
      for (const piece of single ? [inner] : inner.split('\\\\')) {
        rows.push({ from, to: from + piece.length, empty: !piece.trim(), numbered: !frame.starred && !/\\(nonumber|notag)(?![A-Za-z])/.test(piece) });
        from += piece.length + 2;
      }
      const numbered = rows.filter((r) => r.numbered && !r.empty).length;
      for (const { name, at } of frame.labels) {
        const row = rows.find((r) => at - frame.start <= r.to) ?? rows.at(-1);
        if (!row.numbered) give(name, { why: 'unnumbered' });
        else if (numbered > 1) give(name, { why: 'multiline' });
        else target(frame, 'eq', name, frame.start);
      }
    } else if (frame.float) {
      for (const { name, at } of frame.pending) {
        const caption = frame.captions.filter((c) => c.open < at).pop() ?? frame.captions[0];
        if (!caption) give(name, { why: 'no-caption' });
        else target(caption, frame.float, name, caption.close);
      }
    }
  };

  const command = new RegExp(
    `\\\\\\\\|\\\\(begin|end)\\{([^}]*)\\}|\\\\(chapter|section|subsection|subsubsection)(?![A-Za-z])|\\\\(caption)(?![A-Za-z])|\\\\(footnote)(?![A-Za-z])`
    + `|\\\\label\\{([^}]*)\\}|\\\\(${REFERENCE})(?![A-Za-z])\\*?\\s*((?:\\[[^\\]]*\\]\\s*){1,2})?\\{([^}]*)\\}(?:\\{([^}]*)\\})?|\\\\hyperref\\s*\\[([^\\]]*)\\]`,
    'g',
  );
  command.lastIndex = Math.max(body, 0);
  for (let m = command.exec(seen); m; m = command.exec(seen)) {
    const [all, edge, env, level, caption, footnote, label, ref, option, first, second, linked] = m;
    const at = m.index;
    if (edge === 'begin') {
      const starred = env.endsWith('*');
      const base = starred ? env.slice(0, -1) : env;
      const after = /^(\{[^}]*\})?/.exec(seen.slice(at + all.length))[0].length;
      stack.push({
        name: env, base, starred, labels: [], pending: [], captions: [],
        start: at + all.length + (base === 'alignat' ? after : 0),
        float: TABLES.has(env) ? 'tbl' : FIGURES.has(env) ? 'fig' : null,
      });
    } else if (edge === 'end') {
      const open = stack.map((f) => f.name).lastIndexOf(env);
      if (open >= 0) finishEnvironment(stack.splice(open)[0], at);
    } else if (level) {
      const title = argument(seen, at + all.length);
      if (title) heading = { close: title.close, starred: seen[at + all.length] === '*' };
    } else if (caption) {
      const title = argument(seen, at + all.length);
      const float = [...stack].reverse().find((f) => f.float);
      // the [short caption], which pandoc 3.10 does not write for a figure, nor any pandoc for a table
      const short = /^\*?\s*\[((?:[^\][]|\[[^\]]*\])*)\]/.exec(source.slice(at + all.length, title?.open))?.[1].replace(/\s+/g, ' ').trim();
      if (title && float) float.captions.push({ open: title.open, close: title.close, ...(short ? { short } : {}) });
    } else if (footnote) {
      const text = argument(seen, at + all.length);
      if (text) footnotes.push(text);
    } else if (label !== undefined) {
      if (label.includes('#')) continue; // inside a macro definition
      edits.push({ at, end: at + all.length, text: '' });
      const frame = [...stack].reverse().find((f) => !ARRANGING.has(f.name));
      if (footnotes.some((f) => f.open < at && at < f.close)) give(label, { why: 'other' });
      else if (frame && EQUATIONS.has(frame.base)) frame.labels.push({ name: label, at });
      else if (frame?.float) frame.pending.push({ name: label, at });
      else if (frame) give(label, { why: 'other' });
      // A heading's own label: in its title, or with nothing printed between.
      else if (heading && (at < heading.close || !seen.slice(heading.close + 1, at).replace(SILENT, '').trim())) {
        if (heading.starred) give(label, { why: 'unnumbered' });
        else target(heading, 'sec', label, heading.close);
      } else give(label, { why: 'other' });
    } else if (ref) {
      const names = (ref.toLowerCase() === 'crefrange' ? [first, second ?? ''] : first.split(',')).map((n) => n.trim()).filter(Boolean);
      if (!names.length || names.some((n) => n.includes('#'))) continue;
      const marker = `zzref${(state.count += 1)}zz`;
      const used = ref.toLowerCase() === 'crefrange' || second === undefined ? all : all.slice(0, all.indexOf('}') + 1);
      edits.push({ at, end: at + used.length, text: `${marker}{}` });
      state.refs.push({ marker, command: ref, labels: names, ...(option ? { option } : {}), ...(cleveref ? { cleveref } : {}), ...where(at) });
    } else if (linked !== undefined && !linked.includes('#')) {
      const marker = `zzref${(state.count += 1)}zz`;
      edits.push({ at, end: at + all.length, text: `\\href{\\#${marker}}` });
      state.refs.push({ marker, command: 'hyperref', labels: [linked.trim()], ...where(at) });
    }
  }
  while (stack.length) finishEnvironment(stack.pop(), seen.length);

  return edits.sort((a, b) => b.at - a.at || b.end - a.end)
    .reduce((out, e) => out.slice(0, e.at) + e.text + out.slice(e.end), source);
}

// The roots whose raw/ is the author's: where the command is run, and here.
const ROOTS = () => [process.cwd(), join(dirname(fileURLToPath(import.meta.url)), '..')].map((root) => realpathSync(root));
const under = (real, ...folder) => ROOTS().some((root) => `${real}${sep}`.startsWith(join(root, ...folder) + sep));

// Any raw/private/, this repository's or another's (a referenced one has its
// own). Either case of letters: some disks read Raw/Private as the same folder.
const isPrivate = (path) => /(^|[\\/])raw[\\/]private([\\/]|$)/i.test(path);

// A file to read as source: itself, not a link to another, and not private.
// `top` also rules out a linked folder between it and the file.
function mayRead(path, top = dirname(path)) {
  if (!existsSync(path) || !lstatSync(path).isFile()) return false;
  const real = realpathSync(path);
  return real === join(realpathSync(top), relative(top, path)) && !isPrivate(path) && !isPrivate(real);
}

// Whether a path, however it is spelled, comes to a file under a raw/private/:
// as written once `.` and `..` are taken out, or seen from any folder it may be
// read from, a link followed. One built from a macro cannot be worked out here.
const comesToPrivate = (name, bases) => name.includes('\\') || isPrivate(normalize(name)) || bases.some((base) => {
  const path = resolve(base, name);
  return isPrivate(path) || [path, `${path}.tex`, `${path}.sty`].some((p) => existsSync(p) && isPrivate(realpathSync(p)));
});

// pandoc follows these on its own: one that names a private file is taken out.
// \import and \subimport give a folder and a file, joined here; a package list
// is several names.
const withoutPrivate = (text, bases, state) => text.replace(
  /\\(subfile|subfileinclude|usepackage|RequirePackage|import|subimport)(?![A-Za-z])\*?\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}(\s*\{([^{}]*)\})?/g,
  (all, command, first, group, second) => {
    const joined = command.endsWith('import');
    const names = joined ? [`${first.trim()}/${(second ?? '').trim()}`] : first.split(',').map((n) => n.trim());
    const hidden = names.find((name) => comesToPrivate(name, bases));
    if (hidden === undefined) return all;
    state.missing.push(hidden);
    return joined ? '' : (group ?? '');
  },
);

// The commands that pull a file's text in where they stand: \input and
// \include; the subfiles package's \subfile, whose file is a document of its
// own (only its body is read); and the import package's, which name a folder
// and a file, \import's from the main file's folder and \subimport's from the
// folder of the file it stands in, which the \input in the file read then
// follow.
const PULL = new RegExp(
  '\\\\(input|include|subfile|subfileinclude)(?![A-Za-z])\\*?\\s*(?:\\{([^{}]*)\\}|([^\\s{}\\\\#%]+))'
  + '|\\\\(import|inputfrom|includefrom|subimport|subinputfrom|subincludefrom)(?![A-Za-z])\\*?\\s*\\{([^{}]*)\\}\\s*\\{([^{}]*)\\}',
  'g',
);

// Every file these pull in, followed within the main file's folder and under
// the same guard. The text comes back in pieces, each with the file and line
// it was written on.
function inlined(path, file, top, state, base = top, open = new Set(), body = false) {
  const text = readFileSync(path, 'utf8');
  const seen = visible(text);
  const pieces = [];
  // a subfile's own preamble is not the book's
  const begin = body ? seen.indexOf('\\begin{document}') : -1;
  const from = begin < 0 ? 0 : begin + '\\begin{document}'.length;
  // the first one LaTeX reads as one (not in a listing, a \verb or a comment): LaTeX
  // stops reading the subfile there, so what follows was never in the author's PDF
  const close = begin < 0 ? -1 : seen.indexOf('\\end{document}', from);
  const end = close < 0 ? text.length : close;
  let done = from;
  const bases = [dirname(path), base, top, process.cwd(), state.folder];
  const own = (a, b) => pieces.push({ text: withoutPrivate(text.slice(a, b), bases, state), file, line: text.slice(0, a).split('\n').length });
  for (const m of seen.slice(0, end).matchAll(PULL)) {
    if (m.index < from) continue;
    const [, one, braced, bare, two, folder, last] = m;
    const into = two ? resolve(two.startsWith('sub') ? base : top, folder.trim()) : base;
    const leaf = two ? last.trim() : (braced ?? bare).trim();
    const name = two ? `${folder.trim().replace(/\/?$/, '/')}${leaf}` : leaf;
    // one built from a macro cannot be worked out here
    // an \input searches the folder it was read from, then the main file's
    const folders = two || one.startsWith('subfile') || into === top ? [into] : [into, top];
    const found = /[\\#]/.test(`${name}`) ? undefined : folders.flatMap((f) => [leaf, `${leaf}.tex`].map((n) => resolve(f, n)))
      .find((p) => p.startsWith(top + sep) && /\.(tex|rnw)$/i.test(p) && mayRead(p, top));
    // What is not read here is taken out of the copy: pandoc would follow it.
    own(done, m.index);
    done = m.index + m[0].length;
    if (!found) state.missing.push(name);
    else if (!open.has(found)) {
      // a subfile is \subimport-ed from its own folder (subfiles.sty); the
      // import package's commands, \inputfrom and the rest included, move to theirs
      const subfile = one?.startsWith('subfile');
      pieces.push(...inlined(found, relative(top, found), top, state, two ? into : subfile ? dirname(found) : base, new Set([...open, found]), subfile));
    }
  }
  own(done, end);
  return pieces;
}

// Where a place in the joined text stands in the author's files.
function locator(pieces) {
  return (at) => {
    let start = 0;
    for (const piece of pieces) {
      if (at < start + piece.text.length) {
        return { file: piece.file, line: piece.line + piece.text.slice(0, at - start).split('\n').length - 1 };
      }
      start += piece.text.length;
    }
    return { file: pieces.at(-1).file, line: pieces.at(-1).line };
  };
}

function prepare(folder, sources) {
  const state = { labels: {}, refs: [], missing: [], ids: new Set(), count: 0, folder: resolve(folder) };
  const twice = sources.map((s) => basename(s)).find((name, i, all) => all.indexOf(name) !== i);
  if (twice) fail(`two of the sources are called ${twice}, and the copies would overwrite each other; prepare them under different names.`);
  const refused = sources.find((source) => !mayRead(resolve(source)));
  if (refused) fail(`${refused} is not read: it is missing, a link, or under raw/private/.`);
  mkdirSync(folder, { recursive: true });
  for (const source of sources) {
    const out = join(folder, basename(source));
    if (resolve(out) === resolve(source)) fail(`${folder} is where the source is; give an empty scratch folder.`);
    const pieces = inlined(resolve(source), basename(source), dirname(resolve(source)), state);
    writeFileSync(out, mark(pieces.map((p) => p.text).join(''), state, locator(pieces)));
  }
  const { labels, refs, missing } = state;
  writeFileSync(join(folder, 'crossrefs.json'), `${JSON.stringify({ labels, refs, missing }, null, 2)}\n`);
  console.log(`${refs.length} references and ${Object.keys(labels).length} labels marked in ${folder}.`);
}

// ── The converted files ─────────────────────────────────────────────────────
const MARKER = /zz(?:lbl|ref)\d+zz/g;
const strip = (s, marker) => s.replace(new RegExp(`[ \\t\\u00a0]*${marker}(\\{\\})?`), '').replace(/[ \t]+$/, '');

// Put one label on its target, in the form Quarto reads; null when the file
// does not hold the target in a form that can carry it.
// A short caption the conversion did not keep goes in Quarto's fig-scap when
// it is plain words; one written in LaTeX, and a table's, which Quarto has no
// place for, go in `notes` for the report.
const scap = (short) => `fig-scap="${short.replace(/["\\]/g, '\\$&')}"`;
const plainWords = (short) => !/[\\{}$%&#^_~]/.test(short);

function place(text, { id, kind, marker, short }, notes = []) {
  if (!text.includes(marker)) return null;
  const lost = () => notes.push(short);
  const fromSource = () => (short && plainWords(short) ? ` ${scap(short)}` : (short && lost(), ''));
  const lines = text.split('\n');
  const i = lines.findIndex((l) => l.includes(marker));
  if (kind === 'sec' && /^#{1,6} /.test(lines[i])) {
    const attributes = /\s*\{([^{}]*)\}\s*$/.exec(lines[i]);
    const classes = attributes ? attributes[1].split(/\s+/).filter((a) => a && !a.startsWith('#')) : [];
    const title = strip(attributes ? lines[i].slice(0, attributes.index) : lines[i], marker);
    lines[i] = `${title} {${[`#${id}`, ...classes].join(' ')}}`;
    return lines.join('\n');
  }
  if (kind === 'tbl' && /^\s*(Table)?: /.test(lines[i])) {
    lines[i] = `${strip(lines[i], marker)} {#${id}}`;
    if (short) lost();
    return lines.join('\n');
  }
  if (kind === 'fig') {
    const image = /^(\s*!\[.*\]\([^)]*\))(\{.*\})?\s*$/.exec(lines[i]);
    if (image) {
      const kept = image[2] ? ` ${image[2].slice(1, -1)}` : '';
      lines[i] = `${strip(image[1], marker)}{#${id}${kept}${/fig-scap=/.test(kept) ? '' : fromSource()}}`;
      return lines.join('\n');
    }
    // pandoc's other form: a figure block holding a caption block
    const block = /^(:{3,}) figure\n([\s\S]*?)\n:{3,} (?:caption|\{\.caption([^}]*)\})\n([\s\S]*?)\n:{3,}\n\1$/gm;
    let placed = false;
    const out = text.replace(block, (all, fence, content, attributes, caption) => {
      if (!caption.includes(marker)) return all;
      placed = true;
      const written = /short-caption=("(?:\\.|[^"\\])*")/.exec(attributes ?? '');
      return `${fence} {#${id}${written ? ` fig-scap=${written[1]}` : fromSource()}}\n${content}\n${strip(caption, marker)}\n${fence}`;
    });
    return placed ? out : null;
  }
  if (kind === 'eq') {
    let placed = false;
    const out = text.replace(/\$\$([\s\S]*?)\$\$/g, (all, math) => {
      if (!math.includes(marker)) return all;
      placed = true;
      const inner = math.replace(new RegExp(`[ \\t]*${marker}[ \\t]*\\n?`), '')
        .replace(/^\s*\\begin\{(equation|displaymath)\}[ \t]*\n?/, '')
        .replace(/\n?[ \t]*\\end\{(equation|displaymath)\}\s*$/, '')
        .replace(/\\(begin|end)\{(align|eqnarray|flalign)\}/g, '\\$1{aligned}')
        .replace(/\\(begin|end)\{(gather|multline)\}/g, '\\$1{gathered}');
      return `$$${inner}$$ {#${id}}`;
    });
    return placed ? out : null;
  }
  return null;
}

const unresolved = (name, why, shown = '??') => `[${shown}]{.unresolved-ref ref="${name.replace(/"/g, '')}" why="${why}"}`;
const capital = (id) => id[0].toUpperCase() + id.slice(1);

// What one reference command becomes.
function written(command, names, targets, before, after, { option, cleveref } = {}) {
  const kind = command.toLowerCase();
  const one = (name) => {
    const t = targets.get(name);
    // what an option asks for is not known here, and is not guessed
    if (option) return unresolved(name, 'option');
    if (['pageref', 'cpageref'].includes(kind)) return unresolved(name, 'page');
    if (kind === 'nameref') return unresolved(name, 'name');
    if (!t?.id) return unresolved(name, t?.why ?? 'no-label');
    if (kind === 'subref') return unresolved(name, 'other');
    // \vref prints the number and the page: the number follows, the page is named.
    const page = kind === 'vref' ? ` ${unresolved(name, 'page')}` : '';
    if (['autoref', 'cref', 'crefrange'].includes(kind) || (kind === 'vref' && cleveref)) {
      const id = command[0] === 'C' || command === 'Vref' ? capital(t.id) : t.id;
      return `${/[\w@]$/.test(before) || /^[\w:-]/.test(page ? ' ' : after) ? `[@${id}]` : `@${id}`}${page}`;
    }
    const number = `[-@${t.id}]${/^[([{]/.test(page ? ' ' : after) ? '<!-- -->' : ''}`;
    if (kind === 'eqref') return `(${number})`;
    return `${number}${page}`;
  };
  const parts = names.map(one);
  if (kind === 'crefrange') return parts.join(' to ');
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
}

// The spans of a converted file where Markdown is not read: code, math, LaTeX.
function spans(text) {
  const found = [];
  const pattern = /^---\n[\s\S]*?\n---$|^[ \t]*(`{3,}|~{3,})[\s\S]*?^[ \t]*\1`*~*[ \t]*$|(`+)[^\n]*?\2|\$\$[\s\S]*?\$\$|(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\n])+?\$|^\\begin\{([^}]*)\}[\s\S]*?\\end\{\3\}/gm;
  for (const m of text.matchAll(pattern)) {
    if (m[0].startsWith('---') && m.index > 0) continue;
    const type = m[0].startsWith('$') ? 'math' : m[3] !== undefined ? 'latex' : 'code';
    found.push({ start: m.index, end: m.index + m[0].length, type });
  }
  // pandoc writes a plain listing indented by four, which a list item's own
  // paragraphs are too: the line it hangs from tells them apart.
  let at = 0;
  let blank = true;
  let hangs = '';
  let code = false;
  for (const line of text.split('\n')) {
    const indented = /^(    |\t)/.test(line);
    code = indented && (code || (blank && !/^\s*([-*+]|\(?[\w@]+[.)]|\[\^[^\]]*\]:)\s/.test(hangs)));
    if (code) found.push({ start: at, end: at + line.length, type: 'code' });
    blank = !line.trim();
    if (!blank && !indented) hangs = line;
    at += line.length + 1;
  }
  return found;
}
const spanAt = (list, i) => list.find((s) => s.start <= i && i < s.end)?.type;

function convert(files, map) {
  const targets = new Map(Object.entries(map.labels));
  const placed = new Map(); // marker → whether the target got its label
  const shorts = [];
  for (const [name, label] of targets) {
    if (!label.marker || placed.get(label.marker)) continue;
    for (const file of files) {
      const notes = [];
      const out = place(file.text, label, notes);
      if (out !== null) {
        file.text = out;
        placed.set(label.marker, true);
        for (const short of notes) shorts.push({ name, file: file.name, short });
        break;
      }
    }
  }
  for (const [name, label] of targets) if (label.marker && !placed.get(label.marker)) targets.set(name, { why: 'not-carried' });

  const math = [];
  const reached = new Set();
  const refs = new Map(map.refs.map((r) => [r.marker, r]));
  for (const file of files) {
    // a link made by \hyperref
    file.text = file.text.replace(/\[((?:\\.|\[[^\]]*\]|[^\]\\])*)\]\(#(zzref\d+zz)\)/g, (all, words, marker) => {
      const name = refs.get(marker)?.labels[0];
      if (name === undefined) return words;
      reached.add(marker);
      const t = targets.get(name);
      return t?.id ? `[${words}](#${t.id})` : unresolved(name, t?.why ?? 'no-label', words);
    });
    const skip = spans(file.text);
    file.text = file.text.replace(/(zzref\d+zz)(\{\})?/g, (all, marker, braces, at, whole) => {
      const ref = refs.get(marker);
      if (!ref) return all;
      reached.add(marker);
      const where = spanAt(skip, at);
      if (where === 'math') {
        for (const name of ref.labels) math.push({ name, why: 'in-math', file: file.name });
        return '??';
      }
      const lineStart = whole.lastIndexOf('\n', at) + 1;
      if (where === 'latex' || /\\[A-Za-z]+\{[^{}]*$/.test(whole.slice(lineStart, at))) {
        return ref.labels.map((name) => (targets.get(name)?.id ? `\\ref{${targets.get(name).id}}` : unresolved(name, targets.get(name)?.why ?? 'no-label'))).join(', ');
      }
      return written(ref.command, ref.labels, targets, whole.slice(0, at), whole.slice(at + all.length), ref);
    });
    // a reference that reached pandoc unmarked, from a macro of the author's
    file.text = file.text.replace(
      /\[(?:\\.|\[[^\]]*\]|[^\]\\])*\]\(#[^)\s]*\)\{reference-type="([^"]*)"\s+reference="([^"]*)"\}/g,
      (all, type, names, at, whole) => written(type === 'ref+page' ? 'vref' : type.replace('ref+label', 'cref'), names.split(','), targets, whole.slice(0, at), whole.slice(at + all.length)),
    );
    file.text = file.text.replace(MARKER, '');
  }
  const lost = map.refs.filter((r) => !reached.has(r.marker))
    .flatMap((r) => r.labels.map((name) => ({ name, why: 'lost', file: `${r.file}, line ${r.line}` })));
  return { extra: [...math, ...lost], shorts };
}

// ── The report ──────────────────────────────────────────────────────────────
const WORD = '(?:Tables?|Figures?|Figs?\\.|Equations?|Eqns?\\.|Eqs?\\.|Sections?|Sec\\.|Chapters?|Appendix|Appendices|§§?)';
const NUMBER = '\\(?\\[?(?:\\d+(?:\\.\\d+)*[a-z]?|(?<=Appendix[\\s\\u00a0]|Appendices[\\s\\u00a0])[A-Z](?![\\w])(?:\\.\\d+)*)\\)?(?:\\]\\([^)]*\\)(?:\\{[^}]*\\})?)?';
const TYPED = new RegExp(`(?<![\\w@-])${WORD}(?:[\\s\\u00a0]|\\\\ )*${NUMBER}(?:(?:\\s*(?:,|and|to|–|--|-)\\s*)${NUMBER})*`, 'gi');
const plain = (s) => s.replace(/\]\([^)]*\)(\{[^}]*\})?/g, '').replace(/\[/g, '').replace(/\\ | /g, ' ').replace(/\s+/g, ' ').trim();

// The words around a place in a file, as the report quotes them: as code, so
// the wiki site reads no reference or citation in them.
const readable = (s) => s.replace(/\{\.unresolved-ref[^}]*\}/g, '\u0000').replace(/\[([^[\]]*)\]\u0000/g, '$1')
  .replace(/\u0000|`/g, '').replace(/\\ | /g, ' ').replace(/\s+/g, ' ');

function around(text, at, length) {
  const start = text.lastIndexOf('\n', at) + 1;
  const stop = text.indexOf('\n', at + length);
  const before = readable(text.slice(start, at));
  const after = readable(text.slice(at + length, stop < 0 ? text.length : stop));
  const words = [
    before.length > 40 ? `…${before.slice(-40)}` : before,
    readable(text.slice(at, at + length)),
    after.length > 40 ? `${after.slice(0, 40)}…` : after,
  ].join('');
  return `\`${words.trim()}\``;
}

function report(files, { extra = [], shorts = [] }, missing) {
  let live = 0;
  const unconverted = [];
  const typed = [];
  for (const { name: file, text } of files) {
    const skip = spans(text);
    const open = (m) => !['code', 'math'].includes(spanAt(skip, m.index));
    live += [...text.matchAll(/(?<![\w.])-?@(tbl|fig|eq|sec)-[\w-]+/gi)].filter(open).length;
    for (const m of [...text.matchAll(/\{\.unresolved-ref ref="([^"]*)" why="([^"]*)"\}/g)].filter(open)) {
      const span = text.lastIndexOf('[', m.index);
      unconverted.push({ name: m[1], why: m[2], file, near: around(text, span, m.index + m[0].length - span) });
    }
    for (const m of [...text.matchAll(/\\@ref\(([^)]*)\)|\\(?:eq|auto|c|C|page|name)?ref\{(?!(?:tbl|fig|eq|sec)-)([^}]*)\}/g)].filter(open)) {
      unconverted.push({ name: m[1] ?? m[2], why: 'left', file, near: around(text, m.index, m[0].length) });
    }
    for (const m of [...text.matchAll(TYPED)].filter(open)) {
      typed.push(`- "${plain(m[0])}" in ${file}: ${around(text, m.index, m[0].length)}`);
    }
  }
  const lines = [`## ${COPY.heading}`, '', live === 1 ? COPY['count-one'] : COPY.count.replace('{n}', live), ''];
  const list = (heading, intro, items) => lines.push(`### ${heading}`, '', ...(items.length ? [intro, '', ...items] : [COPY.none]), '');
  list(COPY['unconverted-heading'], COPY['unconverted-intro'], [...unconverted, ...extra]
    .map((u) => `- \`${u.name}\` in ${u.file}${u.near ? `: ${u.near}` : ''}. ${COPY[u.why] ?? COPY.other}`));
  list(COPY['typed-heading'], COPY['typed-intro'], typed);
  if (shorts.length) {
    lines.push(`### ${COPY['short-heading']}`, '', COPY['short-intro'], '', ...shorts.map((s) => `- \`${s.name}\` in ${s.file}: \`${s.short.replace(/`/g, '')}\``), '');
  }
  if (missing.length) lines.push(`### ${COPY['inputs-heading']}`, '', ...missing.map((m) => `- \`${m}\``), '');
  return lines.join('\n');
}

// ── The copy, one file per chapter ──────────────────────────────────────────
// Each file is named as its chapter will be placed: 00-front-matter for what
// stands before the first \chapter, NN-<slug> in reading order, 9N-<slug>
// after \appendix (or inside an appendices environment, whose two ends are
// taken out so that no file holds half of one). Each keeps the preamble.
// A Markdown file (pandoc's from Word) is cut on its level-1 headings instead.
const slugOf = (title) => title.replace(MARKER, ' ').replace(/\\[A-Za-z]+\*?/g, ' ').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48).replace(/-+$/, '');

function split(paths) {
  const used = new Set();
  const written = [];
  let chapter = 0;
  let appendix = 0;
  for (const path of paths) {
    const text = readFileSync(path, 'utf8');
    const markdown = /\.(md|qmd|markdown)$/i.test(path);
    const parts = markdown ? markdownParts(path, text) : latexParts(path, text);
    for (const part of parts) {
      const number = part.front ? '00' : part.back ? `9${(appendix += 1)}` : String((chapter += 1)).padStart(2, '0');
      const base = part.front ? '00-front-matter' : `${number}-${part.name}`;
      let name = base;
      for (let n = 2; used.has(name); n += 1) name = `${base}-${n}`;
      used.add(name);
      const out = join(dirname(path), `${name}.${markdown ? 'qmd' : 'tex'}`);
      writeFileSync(out, part.text);
      written.push(out);
    }
  }
  console.log(written.join('\n'));
}

const fromFile = (path) => slugOf(basename(path).replace(/\.[^.]*$/, '')) || 'chapter';

function markdownParts(path, text) {
  // code only: a pair of horizontal rules (---) is not a block
  const code = spans(text).filter((s) => s.type === 'code' && !text.startsWith('---', s.start));
  const starts = [...text.matchAll(/^# .*$/gm)].map((m) => m.index).filter((at) => !spanAt(code, at));
  const trim = (t) => `${t.replace(/^\n+|\s+$/g, '')}\n`;
  const parts = [];
  const front = text.slice(0, starts[0] ?? text.length);
  if (!starts.length) parts.push({ name: fromFile(path), text: trim(front) });
  else if (front.trim()) parts.push({ front: true, text: trim(front) });
  starts.forEach((at, i) => {
    const title = text.slice(at + 2, text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at)).replace(/\s*\{[^{}]*\}\s*$/, '');
    parts.push({ name: slugOf(title) || 'chapter', text: trim(text.slice(at, starts[i + 1] ?? text.length)) });
  });
  return parts;
}

function latexParts(path, text) {
  const seen = visible(text);
  const begin = seen.indexOf('\\begin{document}');
  const from = begin < 0 ? 0 : begin + '\\begin{document}'.length;
  const close = seen.lastIndexOf('\\end{document}');
  const to = close < from ? text.length : close;
  const preamble = begin < 0 ? '' : text.slice(0, begin);
  const appendixAt = [...seen.slice(from, to).matchAll(/\\appendix(?![A-Za-z])|\\begin\{appendices\}/g)].map((m) => from + m.index)[0] ?? Infinity;
  const starts = [...seen.slice(0, to).matchAll(/\\chapter(?![A-Za-z])/g)].map((m) => m.index).filter((at) => at >= from);
  const parts = [];
  const front = text.slice(from, starts[0] ?? to);
  if (!starts.length) parts.push({ name: fromFile(path), text: front, back: false });
  else if (seen.slice(from, starts[0]).replace(SILENT, '').trim()) parts.push({ front: true, text: front });
  starts.forEach((at, i) => {
    const title = argument(seen, at + '\\chapter'.length);
    parts.push({
      name: (title && slugOf(text.slice(title.open + 1, title.close))) || 'chapter',
      text: text.slice(at, starts[i + 1] ?? to),
      back: at > appendixAt,
    });
  });
  for (const part of parts) {
    const body = part.text.replace(/\\(begin|end)\{appendices\}/g, '').replace(/^\n+|\s+$/g, '');
    part.text = `${preamble}\\begin{document}\n${body}\n\\end{document}\n`;
  }
  return parts;
}

function finish(mapPath, paths, reportPath) {
  if (mapPath && !mayRead(resolve(mapPath))) fail(`${mapPath} is not read: it is missing, a link, or under raw/private/.`);
  const map = mapPath ? JSON.parse(readFileSync(mapPath, 'utf8')) : { labels: {}, refs: [], missing: [] };
  const files = paths.map((path) => ({ path, name: basename(path), text: readFileSync(path, 'utf8') }));
  const before = files.map((f) => f.text);
  const found = mapPath ? convert(files, map) : {};
  files.forEach((f, i) => { if (f.text !== before[i]) writeFileSync(f.path, f.text); });
  const section = report(files, found, map.missing);
  // kept for the import report, beside the printed copy
  if (reportPath) writeFileSync(reportPath, `${section}\n`);
  console.log(section);
}

// ── Command line ────────────────────────────────────────────────────────────
function fail(message) {
  console.error(message);
  process.exit(1);
}

// raw/ is the author's: nothing here is written into it.
function outsideRaw(path) {
  let at = resolve(path);
  let rest = '';
  while (!existsSync(at)) {
    rest = join(basename(at), rest);
    at = dirname(at);
  }
  if (under(join(realpathSync(at), rest), 'raw')) {
    fail(`${path} is under raw/, which is never written. Work on a copy outside it.`);
  }
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'prepare' && args.length > 1) {
  const [folder, ...sources] = args;
  outsideRaw(folder);
  prepare(folder, sources);
} else if (mode === 'split' && args.length) {
  for (const file of args) {
    outsideRaw(file);
    if (!mayRead(resolve(file))) fail(`${file} is not read: it is missing, a link, or under raw/private/.`);
  }
  split(args);
} else if (mode === 'finish' && args.length) {
  const options = {};
  while (['--map', '--report'].includes(args[0])) options[args.shift()] = args.shift();
  const files = args;
  if (!files.length) fail('finish: name the converted files.');
  files.forEach(outsideRaw);
  const hidden = [...files, options['--report']].filter(Boolean).find((file) => isPrivate(resolve(file)) || (existsSync(file) && isPrivate(realpathSync(file))));
  if (hidden) fail(`${hidden} is not read: it is under raw/private/.`);
  if (options['--report']) outsideRaw(options['--report']);
  finish(options['--map'] ?? null, files, options['--report']);
} else {
  fail('usage: node tools/crossrefs.mjs prepare <folder> <source.tex> ... | split <folder>/<source.tex> ... | finish [--map <folder>/crossrefs.json] [--report <file>] <file> ...');
}
