// Run: npm test. A cross-reference in an imported dissertation stays a reference.
//
//   node tools/crossrefs.mjs prepare <folder> <main.tex> ...   marks every
//       \ref and \label in copies of the sources, before pandoc sees them
//       (pandoc would write the number a \ref had in the original)
//   node tools/crossrefs.mjs finish [--map <folder>/crossrefs.json] <chapter> ...
//       writes the Quarto cross-references and prints the report section that
//       names every reference it could not convert
//
// Every case builds a SYNTHETIC manuscript in the system temp folder: invented
// text, nothing from a real author. Nothing touches the network. The cases that
// run pandoc itself are skipped on a machine without it, except where
// REQUIRE_PANDOC is set: the template's own CI installs pandoc and sets it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = join(REPO, 'tools', 'crossrefs.mjs');
const read = (rel) => readFileSync(join(REPO, rel), 'utf8');
const flat = (rel) => read(rel).replace(/\s+/g, ' ');
const SKILL = '.claude/skills/import-manuscript/SKILL.md';

const scratch = () => mkdtempSync(join(tmpdir(), 'crossrefs-'));
function put(root, rel, text) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
  return join(root, rel);
}
const get = (path) => readFileSync(path, 'utf8');
const tool = (cwd, ...args) => spawnSync(process.execPath, [TOOL, ...args], { cwd, encoding: 'utf8' });
function ok(result) {
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

// The command the skill gives the assistant is the command these cases run.
const pandocLine = read(SKILL).match(/`pandoc (-f latex [^`]*)`/)?.[1] ?? '';
const pandocArgs = pandocLine.split(/\s+/).filter((a) => a && !a.includes('<'));
const has = (command) => spawnSync(command, ['--version']).status === 0;
const needsPandoc = !has('pandoc') && !process.env.REQUIRE_PANDOC ? { skip: 'pandoc is not on this machine' } : {};

// ── The synthetic dissertation ──────────────────────────────────────────────
const MAIN = String.raw`\documentclass{report}
\usepackage{amsmath,graphicx,hyperref,cleveref}
\newcommand{\tref}[1]{Table~\ref{#1}}
\begin{document}
\input{chapters/methods}
\include{chapters/results}
\end{document}
`;
const METHODS = String.raw`\chapter{Invented methods}\label{ch:methods}
\section{Sampling}
\label{sec:sampling}
Table~\ref{tab:means} shows the invented means. An older draft said Table 2 here.

\begin{table}[h]
\centering
\begin{tabular}{lr}
Group & Mean \\
A & 1 \\
\end{tabular}
\caption{Invented group means}
\label{tab:means}
\end{table}

\begin{figure}
\centering
\includegraphics[width=0.5\textwidth]{square.png}
\caption[Short]{An invented square with $x$}\label{fig:a_square}
\end{figure}

\begin{equation}
\label{eq:line}
y = a + bx
\end{equation}
`;
const RESULTS = String.raw`\chapter{Invented results}
As Chapter~\ref{ch:methods} and Section~\ref{sec:sampling} say, see \autoref{fig:a_square},
Equation~\eqref{eq:line}, \cref{tab:means,fig:a_square} and \tref{tab:means}.
Nothing is called \ref{tab:gone}, and it was on page~\pageref{tab:means}.
% a comment with \ref{tab:comment}
\begin{verbatim}
\ref{tab:verbatim}
\end{verbatim}
`;

function manuscript() {
  const root = scratch();
  put(root, 'raw/manuscript/main.tex', MAIN);
  put(root, 'raw/manuscript/chapters/methods.tex', METHODS);
  put(root, 'raw/manuscript/chapters/results.tex', RESULTS);
  return root;
}

// prepare, split on \chapter as the skill says, pandoc each part, finish.
function imported(root, pandoc = ['pandoc']) {
  ok(tool(root, 'prepare', 'work', 'raw/manuscript/main.tex'));
  const marked = get(join(root, 'work', 'main.tex'));
  const parts = marked.slice(marked.indexOf('\\begin{document}') + 16, marked.indexOf('\\end{document}')).split(/(?=\\chapter[[{*])/).filter((p) => p.includes('\\chapter'));
  const preamble = marked.slice(0, marked.indexOf('\\begin{document}'));
  const files = parts.map((part, i) => {
    const tex = put(root, `work/${i + 1}.tex`, `${preamble}\\begin{document}\n${part}\\end{document}\n`);
    const out = `work/0${i + 1}-chapter.qmd`;
    const run = spawnSync(pandoc[0], [...pandoc.slice(1), ...pandocArgs, tex, '-o', out], { cwd: root, encoding: 'utf8' });
    assert.equal(run.status, 0, `the skill's pandoc command failed: ${run.stderr}`);
    return out;
  });
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', ...files));
  return { report, methods: get(join(root, files[0])), results: get(join(root, files[1])) };
}

function assertImported({ report, methods, results }) {
  const both = methods + results;
  // the table and the sentence that cites it
  assert.match(methods, /Table[\s ]\[-@tbl-means\] shows/);
  assert.match(methods, /: Invented group means \{#tbl-means\}/);
  // heading, figure and equation carry the labels the references name
  assert.match(methods, /^# Invented methods \{#sec-methods\}$/m);
  assert.match(methods, /^## Sampling \{#sec-sampling\}$/m);
  assert.match(methods, /\{#fig-a-square[^}]* fig-scap="Short"\}/, "the figure's short caption is lost");
  assert.match(methods, /\$\$ \{#eq-line\}/);
  assert.ok(!/\\begin\{equation\}/.test(methods), 'a labelled equation is still wrapped in its LaTeX environment');
  // across chapters, with the author's own words kept
  assert.match(results, /Chapter[\s ]\[-@sec-methods\] and Section[\s ]\[-@sec-sampling\]/);
  assert.match(results, /see @fig-a-square/);
  assert.match(results, /Equation[\s ]\(\[-@eq-line\]\)/);
  assert.match(results, /@tbl-means and @fig-a-square and Table[\s ]\[-@tbl-means\]\./);
  // nothing is a fixed number, and no marker is left
  assert.ok(!both.includes('reference-type'), 'pandoc\'s numbered link is still there');
  assert.ok(!/zz(lbl|ref)\d+zz/.test(both), 'a marker is left in a chapter');
  // what could not be converted is visible in the text and named in the report
  assert.match(results, /Nothing is called \[\?\?\]\{\.unresolved-ref ref="tab:gone"/);
  assert.match(results, /on page[\s ]\[\?\?\]\{\.unresolved-ref ref="tab:means"/);
  assert.match(report, /^## Cross-references$/m);
  assert.match(report, /`tab:gone`.*02-chapter\.qmd/);
  assert.match(report, /`tab:means`.*page number/);
  // the number typed by hand stays as written, and is named
  assert.match(methods, /Table[\s ]2 here/);
  assert.match(report, /"Table 2".*01-chapter\.qmd/);
  assert.ok(!report.includes('tab:comment') && !report.includes('tab:verbatim'), 'a comment or a code listing was read as a reference');
}

test("the skill's pandoc command runs, and a \\ref and its \\label come out as a Quarto cross-reference", needsPandoc, () => {
  const root = manuscript();
  const before = [MAIN, METHODS, RESULTS];
  assertImported(imported(root));
  const after = ['main.tex', 'chapters/methods.tex', 'chapters/results.tex'].map((f) => get(join(root, 'raw/manuscript', f)));
  assert.deepEqual(after, before, 'a source under raw/manuscript/ changed');
});

test('the same with the pandoc inside Quarto, which writes figures and equations differently', has('quarto') ? {} : { skip: 'Quarto is not on this machine' }, () => {
  assertImported(imported(manuscript(), ['quarto', 'pandoc']));
});

// ── Without pandoc: what prepare marks, and what finish does with the shapes
//    pandoc writes ───────────────────────────────────────────────────────────
function prepared(tex) {
  const root = scratch();
  put(root, 'src/t.tex', tex);
  ok(tool(root, 'prepare', 'work', 'src/t.tex'));
  return { root, marked: get(join(root, 'work', 't.tex')), map: JSON.parse(get(join(root, 'work', 'crossrefs.json'))) };
}
const marker = (map, label) => map.labels[label].marker;

test('a label with no target Quarto can number is not given one, and says why', () => {
  const { map } = prepared(String.raw`\section*{Star}\label{sec:star}
\begin{align}
a &= b \label{eq:one}\\
c &= d \label{eq:two}
\end{align}
\begin{table}\begin{tabular}{l}a\end{tabular}\label{tab:bare}\end{table}
\begin{theorem}\label{thm:a}T\end{theorem}
\begin{enumerate}\item\label{item:one} one\end{enumerate}
Running text.\label{here}
\section{Real}
Words first, then a label.\label{sec:late}
`);
  const why = Object.fromEntries(Object.entries(map.labels).map(([name, l]) => [name, l.why ?? l.id]));
  assert.deepEqual(why, {
    'sec:star': 'unnumbered', 'eq:one': 'multiline', 'eq:two': 'multiline', 'tab:bare': 'no-caption',
    'thm:a': 'other', 'item:one': 'other', here: 'other', 'sec:late': 'other',
  });
});

test('a \\notag line takes no number: the label on the one numbered line is the equation\'s', () => {
  const { map } = prepared(String.raw`\begin{align}
y &= a + b \label{eq:one}\\
  &= c \notag
\end{align}
\begin{align}
y &= a \nonumber\\
  &= c \label{eq:second}
\end{align}
\begin{align}
y &= a \label{eq:silent} \notag\\
  &= c
\end{align}
\begin{align}
a &= b \label{eq:first}\\
c &= d \\
e &= f \notag
\end{align}
\begin{equation}\label{eq:none}
a \nonumber
\end{equation}
`);
  const got = Object.fromEntries(Object.entries(map.labels).map(([name, l]) => [name, l.why ?? l.id]));
  assert.deepEqual(got, { 'eq:one': 'eq-one', 'eq:second': 'eq-second', 'eq:silent': 'unnumbered', 'eq:first': 'multiline', 'eq:none': 'unnumbered' });
});

test('a lost reference is placed in the file and line the author wrote it on, not in the joined copy', () => {
  const root = scratch();
  put(root, 'src/main.tex', '\\begin{document}\n\\input{chapters/one}\nAfter \\ref{b}.\n\\end{document}\n');
  put(root, 'src/chapters/one.tex', 'First line.\n\nSee \\ref{a}.\n');
  ok(tool(root, 'prepare', 'work', 'src/main.tex'));
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', put(root, 'work/01.qmd', 'Nothing.\n')));
  assert.match(report, /^- `a` in chapters\/one\.tex, line 3\. /m);
  assert.match(report, /^- `b` in main\.tex, line 3\. /m);
});

test('ids are unique, carry the Quarto prefix of the target and not of the old name, and a second label is the same target', () => {
  const { map } = prepared(String.raw`\section{One}\label{a_b}\label{also}
\begin{figure}\includegraphics{s.png}\caption{c}\label{tab:a_b}\end{figure}
\begin{table}\label{a b}\caption{d}\end{table}
\begin{table}\caption{e}\label{tbl:a-b}\end{table}
`);
  const ids = Object.fromEntries(Object.entries(map.labels).map(([name, l]) => [name, l.id]));
  assert.deepEqual(ids, { a_b: 'sec-a-b', also: 'sec-a-b', 'tab:a_b': 'fig-a-b', 'a b': 'tbl-a-b', 'tbl:a-b': 'tbl-a-b-2' });
});

test('a figure pandoc writes as a figure block, and an equation it leaves in its environment, still get their labels', () => {
  const { root, map } = prepared(String.raw`\begin{figure}\includegraphics{s.png}\caption{Two squares}\label{fig:two}\end{figure}
\begin{align}\label{eq:one}
a &= b
\end{align}
See \ref{fig:two} and \ref{eq:one}.
`);
  const qmd = put(root, 'work/01.qmd', `::: figure
![image](s.png) ![image](t.png)

::: {.caption short-caption="S"}
Two squares ${marker(map, 'fig:two')}
:::
:::

$$\\begin{align}
${marker(map, 'eq:one')}
a &= b
\\end{align}$$ See ${map.refs[0].marker} and ${map.refs[1].marker}.
`);
  ok(tool(root, 'finish', '--map', 'work/crossrefs.json', qmd));
  assert.equal(get(qmd), `::: {#fig-two fig-scap="S"}
![image](s.png) ![image](t.png)

Two squares
:::

$$\\begin{aligned}
a &= b
\\end{aligned}$$ {#eq-one} See [-@fig-two] and [-@eq-one].
`);
});

test('a target the conversion did not carry, and a reference it dropped, are both named: nothing goes silently', () => {
  const { root } = prepared(String.raw`\begin{figure}\caption{A drawing}\label{fig:drawn}\end{figure}
See \ref{fig:drawn}.

Dropped: \ref{fig:drawn}.
`);
  const { map } = { map: JSON.parse(get(join(root, 'work', 'crossrefs.json'))) };
  const qmd = put(root, 'work/01.qmd', `See ${map.refs[0].marker}.\n`);
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', qmd));
  assert.match(get(qmd), /See \[\?\?\]\{\.unresolved-ref ref="fig:drawn" why="not-carried"\}\./);
  assert.match(report, /`fig:drawn`.*01\.qmd/);
  assert.match(report, /`fig:drawn`.*did not reach any chapter file/);
});

test('without a map (Word, PDF, Markdown) every number typed by hand is named and none is changed', () => {
  const root = scratch();
  const text = `---
title: Table 9 in a header is not text
---

See Tables 2 and 3, Figure [4](#_Ref1), Equation (5.1), Appendix B, § 2.4 and Fig. 6.

Bookdown wrote \\@ref(fig:old). A table 12 ways is listed too; @tbl-real is not, nor $Table 7$.

\`\`\`
Table 8
\`\`\`
`;
  const qmd = put(root, '01.qmd', text);
  const report = ok(tool(root, 'finish', qmd));
  assert.equal(get(qmd), text);
  for (const typed of ['Tables 2 and 3', 'Figure 4', 'Equation (5.1)', 'Appendix B', '§ 2.4', 'Fig. 6', 'table 12']) {
    assert.ok(report.includes(`"${typed}"`), `${typed} is not named:\n${report}`);
  }
  for (const not of ['Table 7', 'Table 8', 'Table 9']) assert.ok(!report.includes(`"${not}"`), `${not} should not be named`);
  assert.match(report, /`fig:old`/);
});

test('the report is the same when finish is run again, and says so when there is nothing to fix', () => {
  const root = scratch();
  const qmd = put(root, '01.qmd', 'Lost [??]{.unresolved-ref ref="tab:x" why="no-label"} here, @tbl-a and [-@fig-b].\n');
  const first = ok(tool(root, 'finish', qmd));
  assert.equal(ok(tool(root, 'finish', qmd)), first);
  assert.match(first, /^2 cross-references/m);
  assert.match(first, /`tab:x`/);
  const clean = put(root, '02.qmd', 'Only @sec-a.\n');
  const none = ok(tool(root, 'finish', clean));
  assert.ok(none.includes('None.') && !none.includes('`tab:x`'));
});

test('the words quoted in the report are readable, and are code so the wiki site reads no reference in them', () => {
  const root = scratch();
  const qmd = put(root, '01.qmd', 'In [-@tbl-a] and [??]{.unresolved-ref ref="tab:x" why="no-label"} and Table 2, `so`.\n');
  const report = ok(tool(root, 'finish', qmd));
  assert.match(report, /^- `tab:x` in 01\.qmd: `In \[-@tbl-a\] and \?\? and Table 2, so\.`\. /m);
  assert.match(report, /^- "Table 2" in 01\.qmd: `In \[-@tbl-a\] and \?\? and Table 2, so\.`$/m);
});

test('the tool writes nothing under raw/', () => {
  const root = manuscript();
  assert.notEqual(tool(root, 'prepare', 'raw/manuscript/work', 'raw/manuscript/main.tex').status, 0);
  assert.notEqual(tool(root, 'finish', 'raw/manuscript/chapters/results.tex').status, 0);
  assert.ok(!existsSync(join(root, 'raw/manuscript/work')));
  assert.equal(get(join(root, 'raw/manuscript/chapters/results.tex')), RESULTS);
});

test("a folder named raw above the repository is not the author's raw/", () => {
  const root = join(scratch(), 'raw', 'repo');
  put(root, 'raw/manuscript/t.tex', '\\section{A}\\label{a}\n');
  ok(tool(root, 'prepare', 'work', 'raw/manuscript/t.tex'));
});

test('two sources with one file name are refused, so neither overwrites the other', () => {
  const root = scratch();
  put(root, 'one/main.tex', 'One.\n');
  put(root, 'two/main.tex', 'Two.\n');
  const run = tool(root, 'prepare', 'work', 'one/main.tex', 'two/main.tex');
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /main\.tex/);
});

test('an index entry or spacing between a heading and its label leaves it the heading\'s label', () => {
  const { map } = prepared(String.raw`\section{A}
\index{sampling}\vspace{1em}
\label{sec:a}
\subsection{B}
\addcontentsline{toc}{section}{B}\label{sec:b}
`);
  assert.deepEqual([map.labels['sec:a'].id, map.labels['sec:b'].id], ['sec-a', 'sec-b']);
});

test('prepare never opens a link or a private file, and leaves pandoc no \\input to follow to one', () => {
  const root = scratch();
  put(root, 'raw/private/secret.tex', 'SYNTHETIC-SECRET\n');
  put(root, 'raw/manuscript/main.tex', 'A.\n\\input{linked}\n\\input{folder/secret}\n\\input{../private/secret}\n\\input raw/private/secret\n\\include{raw/private/secret}\nB.\n');
  symlinkSync(join(root, 'raw/private/secret.tex'), join(root, 'raw/manuscript/linked.tex'));
  symlinkSync(join(root, 'raw/private'), join(root, 'raw/manuscript/folder'));
  ok(tool(root, 'prepare', 'work', 'raw/manuscript/main.tex'));
  const marked = get(join(root, 'work/main.tex'));
  assert.ok(!marked.includes('SYNTHETIC-SECRET'), 'private text was copied');
  assert.ok(!/\\(input|include)/.test(marked), `pandoc is left a file to read:\n${marked}`);
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', put(root, 'work/01.qmd', 'A.\n')));
  for (const name of ['linked', 'folder/secret', '../private/secret', 'raw/private/secret']) assert.ok(report.includes(`- \`${name}\``), `${name} is not listed`);

  for (const [i, source] of ['raw/private/secret.tex', 'raw/manuscript/linked.tex'].entries()) {
    const run = tool(root, 'prepare', `refused${i}`, source);
    assert.notEqual(run.status, 0, `${source} was read`);
    assert.ok(!existsSync(join(root, `refused${i}`, source.split('/').pop())));
  }
});

test('a comment, \\verb or address that only mentions a listing or a % hides no real reference', () => {
  const { marked, map } = prepared(String.raw`% \begin{verbatim}
\verb|\begin{verbatim}| and \url{http://a/b%20c} see \cref{tab:a}.
\begin{table}\caption{c}\label{tab:a}\end{table}
Half\\% \begin{comment}
Then \ref{tab:a}.
\begin{verbatim}
% \end{nothing} \ref{tab:code}
\end{verbatim}
Last \ref{tab:a}.
`);
  assert.equal(map.labels['tab:a'].id, 'tbl-a');
  assert.deepEqual(map.refs.map((r) => r.labels[0]), ['tab:a', 'tab:a', 'tab:a']);
  assert.ok(marked.includes('\\ref{tab:code}'), 'a reference inside a listing was marked');
});

// pandoc 3.10 writes a captioned figure as an image line and drops its short
// caption; 3.1 wrote it on the caption block. Neither writes a table's.
test("a figure's short caption comes through in Quarto's fig-scap, whichever form pandoc wrote; one that cannot is named", () => {
  const { root, map } = prepared(String.raw`\begin{figure}\includegraphics{s.png}\caption[Short one]{A square}\label{fig:image}\end{figure}
\begin{figure}\includegraphics{t.png}\caption[Say "two"]{Two}\label{fig:block}\end{figure}
\begin{figure}\includegraphics{u.png}\caption[Kept]{Three}\label{fig:kept}\end{figure}
\begin{figure}\includegraphics{v.png}\caption[With $x$]{Four}\label{fig:math}\end{figure}
\begin{table}\caption[Short means]{Means}\label{tab:means}\end{table}
\begin{figure}\includegraphics{w.png}\caption{No short}\label{fig:plain}\end{figure}
`);
  assert.equal(map.labels['fig:image'].short, 'Short one');
  const qmd = put(root, 'work/01.qmd', `![A square ${marker(map, 'fig:image')}](s.png)

::: figure
![image](t.png)

::: caption
Two ${marker(map, 'fig:block')}
:::
:::

::: figure
![image](u.png)

::: {.caption short-caption="Kept by pandoc"}
Three ${marker(map, 'fig:kept')}
:::
:::

![Four ${marker(map, 'fig:math')}](v.png)

  ---
  a
  ---

  : Means ${marker(map, 'tab:means')}

![No short ${marker(map, 'fig:plain')}](w.png)
`);
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', qmd));
  const text = get(qmd);
  assert.match(text, /^!\[A square\]\(s\.png\)\{#fig-image fig-scap="Short one"\}$/m);
  assert.match(text, /^::: \{#fig-block fig-scap="Say \\"two\\""\}$/m);
  assert.match(text, /^::: \{#fig-kept fig-scap="Kept by pandoc"\}$/m);
  assert.match(text, /^!\[Four\]\(v\.png\)\{#fig-math\}$/m);
  assert.match(text, /^!\[No short\]\(w\.png\)\{#fig-plain\}$/m);
  assert.match(text, /: Means \{#tbl-means\}/);
  assert.match(report, /^### Short captions not carried$/m);
  assert.match(report, /^- `fig:math` in 01\.qmd: `With \$x\$`$/m);
  assert.match(report, /^- `tab:means` in 01\.qmd: `Short means`$/m);
  assert.ok(!/`fig:(image|block|kept|plain)`/.test(report), report);
});

// cleveref's \cref takes no option; one written with one stopped pandoc
// ("unexpected ["). It is marked, left as ?? and named, never guessed at.
const OPTION = String.raw`\documentclass{report}
\usepackage{cleveref}
\begin{document}
\begin{table}\caption{Means}\label{tab:a}\begin{tabular}{l}a\end{tabular}\end{table}
Opt: \cref[x]{tab:a} and \Cref*[y]{tab:a}. Plain: \cref{tab:a}.
\end{document}
`;

test('a reference written with an option in square brackets is marked, so it does not reach pandoc', () => {
  const { marked, map } = prepared(OPTION);
  assert.ok(!/\\[cC]ref\*?\[/.test(marked), `a reference with an option is left for pandoc:\n${marked}`);
  assert.deepEqual(map.refs.map((r) => [r.labels, r.option ?? null]), [[['tab:a'], '[x]'], [['tab:a'], '[y]'], [['tab:a'], null]]);
});

test('pandoc converts a chapter with such a reference, and the reference is left as ?? and named', needsPandoc, () => {
  const { root } = prepared(OPTION);
  const run = spawnSync('pandoc', [...pandocArgs, 'work/t.tex', '-o', 'work/01.qmd'], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, `pandoc stopped: ${run.stderr}`);
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', 'work/01.qmd'));
  const qmd = get(join(root, 'work/01.qmd'));
  assert.match(qmd, /Opt: \[\?\?\]\{\.unresolved-ref ref="tab:a" why="option"\} and \[\?\?\]\{\.unresolved-ref ref="tab:a" why="option"\}\. Plain: @tbl-a\./);
  assert.match(report, /^- `tab:a` in 01\.qmd: .*option in square brackets/m);
});

// With cleveref, \vref and \Vref print the type word, as \cref and \Cref do
// (cleveref.sty: \vref is \cref@vref{cref}); without it, varioref's print
// the number only. Either way the page is named as not given.
test('\\vref and \\Vref keep the type word when cleveref is loaded, and only then', () => {
  for (const [preamble, vref, Vref] of [
    ['\\usepackage{varioref}\n\\usepackage[capitalise]{cleveref}', '@tbl-a', '@Fig-b'],
    ['\\usepackage{hyperref,varioref,cleveref}', '@tbl-a', '@Fig-b'],
    ['\\usepackage{varioref}', '[-@tbl-a]', '[-@fig-b]'],
    ['\\usepackage{varioref}\n% \\usepackage{cleveref}', '[-@tbl-a]', '[-@fig-b]'],
  ]) {
    const { root, map } = prepared(`\\documentclass{report}\n${preamble}\n\\begin{document}
\\begin{table}\\caption{Means}\\label{tab:a}\\end{table}
\\begin{figure}\\includegraphics{s.png}\\caption{Square}\\label{fig:b}\\end{figure}
See \\vref{tab:a}. \\Vref{fig:b} shows it.
\\end{document}\n`);
    const qmd = put(root, 'work/01.qmd', `: Means ${marker(map, 'tab:a')}\n\n![Square ${marker(map, 'fig:b')}](s.png)\n\nSee ${map.refs[0].marker}{}. ${map.refs[1].marker}{} shows it.\n`);
    ok(tool(root, 'finish', '--map', 'work/crossrefs.json', qmd));
    const page = (name) => `\\[\\?\\?\\]\\{\\.unresolved-ref ref="${name}" why="page"\\}`;
    const esc = (s) => s.replace(/[[\]-]/g, '\\$&');
    assert.match(get(qmd), new RegExp(`See ${esc(vref)} ${page('tab:a')}\\. ${esc(Vref)} ${page('fig:b')} shows it\\.`), preamble);
  }
});

// ── The skill's words ───────────────────────────────────────────────────────
test('the skill runs the tool around pandoc, keeps its list in the report, and never types a number in', () => {
  const skill = flat(SKILL);
  for (const needle of [
    '`node tools/crossrefs.mjs prepare <scratch folder> <main source file> …`',
    '`node tools/crossrefs.mjs finish --map <scratch folder>/crossrefs.json <every converted file>`',
    'copy the `## Cross-references` section it prints, whole, into `wiki/analyses/manuscript-import.md`',
    'Never replace a cross-reference, or a `??`, with a number',
    'add each one you find to that section, by name',
    'under `raw/manuscript/`, or in the referenced repository, read where it is',
  ]) {
    assert.ok(skill.includes(needle), `the skill does not say: ${needle}`);
  }
  assert.ok(skill.indexOf('crossrefs.mjs prepare') < skill.indexOf('`pandoc -f latex'), 'prepare comes after pandoc');
  assert.ok(!skill.includes('--citeproc=false'), 'pandoc refuses --citeproc=false');
});

// The same skill's words on the lock, beside its other words.
test('the line added to LOCKED.md has the originals win about what version 1.0 says, not over a revision', () => {
  const skill = read(SKILL).replace(/\n> ?/g, ' ').replace(/\s+/g, ' ');
  for (const needle of [
    'The original files, not the working copy, remain the record of version 1.0: if the two disagree about what version 1.0 says, the originals win.',
    'A revision the author asks for in the working copy differs from the originals on purpose, and the originals do not override it.',
  ]) {
    assert.ok(skill.includes(needle), `the skill's line for LOCKED.md does not say: ${needle}`);
  }
  assert.ok(!skill.includes('if the two ever disagree'), 'the old line, which reads as the originals overriding a revision, is still there');
  assert.ok(!skill.includes('These files remain'), 'after naming the working copy, "these files" can be read as the chapters');
});

test('finish reads no map that is a link or private', () => {
  const root = scratch();
  const map = '{"labels":{},"refs":[],"missing":["SYNTHETIC-SECRET"]}\n';
  put(root, 'raw/private/map.json', map);
  put(root, 'work/real.json', map);
  mkdirSync(join(root, 'linked'));
  symlinkSync(join(root, 'work/real.json'), join(root, 'linked/crossrefs.json'));
  const qmd = put(root, 'work/01.qmd', 'Text.\n');
  for (const path of ['raw/private/map.json', 'linked/crossrefs.json', 'work/absent.json']) {
    const run = tool(root, 'finish', '--map', path, qmd);
    assert.notEqual(run.status, 0, `${path} was read`);
    assert.ok(!run.stdout.includes('SYNTHETIC-SECRET'));
    assert.match(run.stderr, /is not read/);
  }
  assert.ok(ok(tool(root, 'finish', '--map', 'work/real.json', qmd)).includes('SYNTHETIC-SECRET'));
});

test('AGENTS.md draws the line the LOCKED.md sentence draws, and lists the tool', () => {
  const agents = flat('AGENTS.md');
  assert.ok(agents.includes('Where the files of version 1.0 and anything else disagree about what version 1.0 says, they win. A revision the author asks for in the working copy differs from them on purpose, and they do not override it.'), 'AGENTS.md does not say that the originals do not override a revision');
  assert.match(read('AGENTS.md'), /^\| `tools\/crossrefs\.mjs` \| .*`\/import-manuscript`.* \|$/m);
});

test("the skill has the import report say that a figure's short caption may be lost", () => {
  assert.ok(flat(SKILL).includes("Say there too, in one line, that a figure's short caption (`\\caption[…]`) may be lost in the conversion, and that the author should check the figure captions."));
});

test("raw/private/ is refused wherever it is: a referenced repository's too", () => {
  const root = scratch();
  const other = scratch(); // the referenced repository, neither this one nor the folder the command runs in
  put(other, 'raw/private/secret.tex', 'SYNTHETIC-SECRET\n');
  put(other, 'main.tex', 'A.\n\\input{raw/private/secret}\n\\include{raw/private/secret}\n\\input raw/private/secret\nB.\n');
  ok(tool(root, 'prepare', 'work', join(other, 'main.tex')));
  const marked = get(join(root, 'work/main.tex'));
  assert.ok(!marked.includes('SYNTHETIC-SECRET'), 'private text was copied');
  assert.ok(!/\\(input|include)/.test(marked), `pandoc is left a file to read:\n${marked}`);

  // pandoc follows these itself, so none that names a private file stays in the copy
  put(other, 'second.tex', '\\usepackage[x]{amsmath,raw/private/secret}\nA \\subfile{raw/private/secret} B \\subimport{raw/private/}{secret}\n\\usepackage{graphicx}\n');
  ok(tool(root, 'prepare', 'work2', join(other, 'second.tex')));
  const second = get(join(root, 'work2/second.tex'));
  assert.ok(!second.includes('private'), `pandoc is left a private file to read:\n${second}`);
  assert.ok(second.includes('\\usepackage{graphicx}') && second.includes('A  B'), second);

  const qmd = put(root, 'work/01.qmd', 'Text.\n');
  const map = put(other, 'raw/private/map.json', '{"labels":{},"refs":[],"missing":["SYNTHETIC-SECRET"]}\n');
  const chapter = put(other, 'raw/private/chapter.qmd', 'Table 2 SYNTHETIC-SECRET\n');
  for (const args of [
    ['prepare', 'refused', join(other, 'raw/private/secret.tex')],
    ['finish', '--map', map, qmd],
    ['finish', chapter],
  ]) {
    const run = tool(root, ...args);
    assert.notEqual(run.status, 0, `${args.join(' ')} read a private file`);
    assert.ok(!run.stdout.includes('SYNTHETIC-SECRET'));
  }
  assert.ok(!existsSync(join(root, 'refused/secret.tex')));
});

test('no spelling of a private path stays in the copy, for any command pandoc follows', () => {
  const root = scratch();
  put(root, 'raw/private/s.tex', 'SYNTHETIC-SECRET\n');
  put(root, 'raw/foo/keep.tex', 'x\n');
  put(root, 'raw/manuscript/keep.sty', 'x\n');
  symlinkSync(join(root, 'raw/private/s.tex'), join(root, 'raw/manuscript/linked.tex'));
  const spellings = [
    '\\subfile{raw/foo/../private/s}',
    '\\subimport{raw/}{private/s}',
    '\\import{raw/foo/}{../private/s}',
    '\\subimport*{../}{private/s}',
    '\\subfile{../private/s}', // from the source's own folder
    '\\subfileinclude{./..//private/./s}',
    '\\usepackage{amsmath, ../private/s}',
    '\\RequirePackage[x]{raw/foo/../private/s}',
    '\\subfile{linked}',
    '\\newcommand{\\where}{raw/private}\\subfile{\\where/s}',
    '\\input{raw/foo/../private/s}',
    '\\include{../private/s}',
    '\\input{linked}',
  ];
  put(root, 'raw/manuscript/main.tex', `${spellings.map((s, i) => `L${i} ${s} R`).join('\n')}\n\\usepackage{keep}\n\\subfile{chapters/one}\n\\subimport{chapters/}{two}\n`);
  ok(tool(root, 'prepare', 'work', 'raw/manuscript/main.tex'));
  const marked = get(join(root, 'work/main.tex'));
  assert.ok(!marked.includes('SYNTHETIC-SECRET'));
  const left = marked.split('\n').filter((line) => /^L\d/.test(line) && /\\(subfile|subfileinclude|import|subimport|usepackage|RequirePackage|input|include)(?![A-Za-z])/.test(line));
  assert.deepEqual(left, [], 'pandoc is left a private file to read');
  assert.ok(marked.includes('\\usepackage{keep}'), 'a package that is not private was taken out');
  // a \subfile or \subimport of a file that is not there is not left for pandoc either: it is named
  for (const gone of ['\\subfile{chapters/one}', '\\subimport{chapters/}{two}']) assert.ok(!marked.includes(gone), `${gone} is left for pandoc`);
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', put(root, 'work/01.qmd', 'A.\n')));
  for (const name of ['chapters/one', 'chapters/two']) assert.ok(report.includes(`- \`${name}\``), `${name} is not listed`);
});

test('a chapter pulled in by \\subfile or \\import is in the copy, its body only, and its references are placed where the author wrote them', () => {
  const root = scratch();
  put(root, 'src/main.tex', '\\documentclass{report}\n\\usepackage{subfiles,import}\n\\begin{document}\n\\subfile{chapters/one}\n\\import{parts/}{two}\n\\end{document}\n');
  put(root, 'src/chapters/one.tex', '\\documentclass[../main.tex]{subfiles}\n\\usepackage{SUBFILE-PREAMBLE}\n\\begin{document}\n\\chapter{One}\n\\begin{table}\\caption{Means}\\label{tab:a}\\end{table}\nSee \\ref{tab:a} and \\ref{gone:one}.\n\\end{document}\nAFTER-END\n');
  put(root, 'src/parts/two.tex', '\\chapter{Two}\n\\subimport{sub/}{three}\n');
  // \subimport's folder is the one its file stands in; an \input there reads from it
  put(root, 'src/parts/sub/three.tex', 'Back to \\ref{tab:a}.\n\\input{four}\n');
  put(root, 'src/parts/sub/four.tex', 'Lost \\ref{gone:four}.\n');
  ok(tool(root, 'prepare', 'work', 'src/main.tex'));
  const marked = get(join(root, 'work/main.tex'));
  for (const text of ['\\chapter{One}', '\\chapter{Two}', 'Back to', 'Lost']) assert.ok(marked.includes(text), `${text} is not in the copy:\n${marked}`);
  for (const text of ['SUBFILE-PREAMBLE', 'AFTER-END', '\\documentclass[../main.tex]']) assert.ok(!marked.includes(text), `the subfile's ${text} is in the copy`);
  assert.doesNotMatch(marked, /\\(subfile|import|subimport|input)(?![A-Za-z])/, 'pandoc is left a file to follow');
  const map = JSON.parse(get(join(root, 'work/crossrefs.json')));
  assert.equal(map.labels['tab:a'].id, 'tbl-a');
  assert.deepEqual(map.missing, []);
  const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', put(root, 'work/01.qmd', 'Nothing.\n')));
  assert.match(report, /^- `gone:one` in chapters\/one\.tex, line 6\. /m);
  assert.match(report, /^- `gone:four` in parts\/sub\/four\.tex, line 1\. /m);
});

// What a \subfile or an \import pulls in is read under the same guard as an
// \input, and so is every file it pulls in itself, from its own folder.
const PULLED_SPELLINGS = [
  '\\input{raw/foo/../private/s}',
  '\\input{../private/s}',
  '\\input{../../private/s}',
  '\\include{./..//../private/./s}',
  '\\input{linked}',
  '\\input{folder/s}',
  '\\input raw/private/s',
  '\\subfile{../../private/s}',
  '\\subfileinclude{raw/foo/../private/s}',
  '\\import{raw/}{private/s}',
  '\\subimport{../../}{private/s}',
  '\\subimport*{folder/}{s}',
  '\\inputfrom{raw/foo/../}{private/s}',
  '\\subincludefrom{../../private/}{s}',
  '\\usepackage{amsmath, raw/foo/../private/s}',
  '\\newcommand{\\where}{raw/private}\\input{\\where/s}',
];
const PULLING = /\\(input|include|subfile|subfileinclude|import|subimport|inputfrom|includefrom|subinputfrom|subincludefrom|usepackage|RequirePackage)(?![A-Za-z])/;

for (const [where, main] of [['in its own folder', 'raw/manuscript/main.tex'], ['at the repository root', 'main.tex']]) {
  test(`no file a \\subfile or an \\import pulls in, nor any it pulls in, reaches the copy from raw/private/ (main file ${where})`, () => {
    const root = scratch();
    const top = dirname(join(root, main));
    put(root, 'raw/private/s.tex', 'SYNTHETIC-SECRET\n');
    put(root, 'raw/private/private.tex', 'SYNTHETIC-SECRET\n');
    put(root, 'raw/foo/keep.tex', 'x\n');
    const body = PULLED_SPELLINGS.map((s, i) => `L${i} ${s} R`).join('\n');
    put(top, 'chapters/one.tex', `\\documentclass[../main.tex]{subfiles}\n\\begin{document}\n\\chapter{One}\n${body}\n\\end{document}\n`);
    put(top, 'parts/two.tex', `\\chapter{Two}\n${body}\n`);
    for (const folder of ['chapters', 'parts']) {
      symlinkSync(join(root, 'raw/private/s.tex'), join(top, folder, 'linked.tex'));
      symlinkSync(join(root, 'raw/private'), join(top, folder, 'folder'));
    }
    put(root, main, `\\documentclass{report}\n\\begin{document}\n\\subfile{chapters/one}\n\\import{parts/}{two}\n\\subimport{parts/}{two}\n${body}\n\\end{document}\n`);
    ok(tool(root, 'prepare', 'work', main));
    const marked = get(join(root, 'work/main.tex'));
    assert.ok(!marked.includes('SYNTHETIC-SECRET'), 'private text was copied');
    const left = marked.split('\n').filter((line) => /^L\d/.test(line) && PULLING.test(line));
    assert.deepEqual(left, [], 'pandoc is left a file to read');
    const report = ok(tool(root, 'finish', '--map', 'work/crossrefs.json', put(root, 'work/01.qmd', 'A.\n')));
    assert.ok(!report.includes('SYNTHETIC-SECRET'));
  });
}
