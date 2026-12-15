/** Regression checks for Swipe Reader import and preview (run with node --test scripts/swipe-reader-regression.test.mjs). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
const root = new URL('../src/modules/swipe-pdf-reader/', import.meta.url);
const source = (path) => readFileSync(new URL(path, root), 'utf8');
const moduleOf = async (path) => import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(source(path), { mode: 'transform' })).toString('base64'));

test('file formats recognise mobile picks with missing MIME types', async () => {
  const { formatOfFile } = await moduleOf('utils/formats.ts');
  for (const [name, expected] of [['sample.HTML','html'], ['notes.md','md'], ['scan.PDF','pdf'], ['word.docx','docx'], ['notes.txt','txt'], ['image.png',null]]) assert.equal(formatOfFile(name), expected);
});

test('preview policy keeps script mode separate from the same-origin static frame', () => {
  const viewer = source('components/read/SandboxedHtml.tsx');
  assert.match(viewer, /active \? 'allow-scripts' : 'allow-same-origin/);
  const preview = source('utils/htmlPreview.ts');
  assert.match(preview, /connect-src 'none'/);
  assert.match(preview, /doc\.head\.prepend\(csp/);
  assert.match(preview, /if \(!interactive\) doc\.querySelectorAll\('script'\)/);
});

test('mobile file and folder inputs remain available without desktop picker', () => {
  const folder = source('components/library/LocalFolder.tsx');
  assert.doesNotMatch(folder, /if \(!canOpenFolder\(\)\) return null/);
  assert.match(folder, /setAttribute\('webkitdirectory'/);
  assert.match(folder, /filePicker\.current\?\.click\(\)/);
  assert.match(folder, /folderPicker\.current\?\.click\(\)/);
});

test('full-screen and new-tab controls are visible without breakpoint gating', () => {
  const reader = source('components/DocumentScreen.tsx');
  assert.match(reader, /Full screen<\/button>/);
  assert.match(reader, /target="_blank" rel="noopener noreferrer"/);
  assert.match(reader, /createPortal\(/);
  assert.match(reader, /Exit full screen/);
});

test('folder HTML assets only resolve within the selected folder', async () => {
  const code = source('utils/localHtmlAssets.ts').replace(/^import .*;\n/, '');
  const { resolveLocalPath } = await import('data:text/javascript;base64,' + Buffer.from(stripTypeScriptTypes(code, { mode: 'transform' })).toString('base64'));
  assert.equal(resolveLocalPath('chapter/page.html', '../styles.css'), 'styles.css');
  assert.equal(resolveLocalPath('chapter/page.html', 'images/a%20b.png?x=1'), 'chapter/images/a b.png');
  assert.equal(resolveLocalPath('chapter/page.html', '../../private.txt'), null);
  assert.equal(resolveLocalPath('chapter/page.html', 'https://example.com/x'), null);
  assert.equal(resolveLocalPath('chapter/page.html', '/private.txt'), null);
});
