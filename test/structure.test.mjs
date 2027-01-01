// Keeps the ICM folders honest: instructions that are out of date are worse than none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const read = (f) => readFileSync(f, 'utf8');
const notes = readdirSync('.', { recursive: true }).map((f) => f.replaceAll('\\', '/'))
  .filter((f) => f.endsWith('.md') && !/(^|\/)(node_modules|\.\w+)\//.test(f));

test('every link in the notes works', () => {
  for (const f of notes) {
    for (const [, to] of read(f).matchAll(/\]\((?!https?:)([^)#]+)[^)]*\)/g)) assert.ok(existsSync(join(dirname(f), to)), `${f}: ${to}`);
  }
});
test('the entry file and the contracts stay short', () => {
  const lines = (f) => read(f).split('\n').length;
  assert.ok(lines('AGENTS.md') <= 60);
  for (const f of notes.filter((x) => x.endsWith('CONTEXT.md'))) assert.ok(lines(f) <= 80, f);
});
test('every stage says what goes in, what comes out and how to check it', () => {
  for (const s of readdirSync('stages')) for (const h of ['Inputs', 'Process', 'Outputs', 'Check']) assert.match(read(`stages/${s}/CONTEXT.md`), new RegExp(`^## ${h}$`, 'm'), s);
});
test('every code file is listed in its folder, and every listed file exists', () => {
  for (const [dir, sub] of [['lib', ''], ['test', ''], ['even-app', 'src/']]) {
    const listed = [...read(`${dir}/CONTEXT.md`).matchAll(/^\| `([^`]+)`/gm)].map((m) => m[1]);
    for (const f of readdirSync(join(dir, sub)).filter((x) => /\.m?js$/.test(x))) assert.ok(listed.includes(sub + f), `${dir}/CONTEXT.md does not list ${sub}${f}`);
    for (const f of listed) assert.ok(existsSync(join(dir, f)), `${dir}/CONTEXT.md lists ${f}`);
  }
});
test('every feature has a status', () => {
  for (const d of readdirSync('work', { withFileTypes: true }).filter((x) => x.isDirectory())) assert.match(read(`work/${d.name}/plan.md`), /^---\nstatus: (planned|building|checking|done|parked)\nnext: .+\n---/, d.name);
});
test('no handoff file is committed', () => {
  let files; try { files = execFileSync('git', ['ls-files'], { encoding: 'utf8' }); } catch { return; } // not a git checkout
  assert.doesNotMatch(files, /^HANDOFF.*\.md$/m);
});
