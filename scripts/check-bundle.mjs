#!/usr/bin/env node
/**
 * Bundle budget gate.
 *
 * The shipped app used to ship one 1.27 MB (339 kB gzip) chunk before the login
 * screen painted. The public entry must stay small; the authenticated app is
 * loaded lazily and is allowed to be bigger.
 *
 * "Entry" is measured from `dist/index.html`: the entry chunk *plus* every
 * module it preloads. Splitting a heavy dependency into a `vendor-*` chunk does
 * not make the first paint any cheaper, so the gate must not be fooled by it.
 *
 * Run after `npm run build`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const DIST = 'dist/assets';
const ENTRY_HTML = 'dist/index.html';
const ENTRY_BUDGET_GZIP_KB = 220;
// The whiteboard, PDF import/renderer (pdfjs-dist), session recording and the
// live meeting room are lazy chunks: they ship in `dist` but are only fetched
// when a class starts. The total budget covers all of them so a regression in
// any screen is still caught.
const TOTAL_JS_BUDGET_GZIP_KB = 640;

function kb(bytes) {
  return Math.round((bytes / 1024) * 10) / 10;
}

let files;
let initialFiles;
try {
  files = readdirSync(DIST).filter((file) => file.endsWith('.js'));
  const html = readFileSync(ENTRY_HTML, 'utf8');
  initialFiles = [...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((match) => match[1]);
} catch {
  console.error('check-bundle: dist/ not found. Run "npm run build" first.');
  process.exit(1);
}
if (initialFiles.length === 0) {
  console.error('check-bundle: no initial JS found in dist/index.html — Vite output changed shape, update this gate.');
  process.exit(1);
}

const rows = files.map((file) => {
  const raw = readFileSync(join(DIST, file));
  return {
    file,
    raw: statSync(join(DIST, file)).size,
    gzip: gzipSync(raw).length,
  };
});

rows.sort((a, b) => b.gzip - a.gzip);

const byFile = new Map(rows.map((row) => [row.file, row]));
const initialRows = initialFiles.map((file) => {
  const row = byFile.get(file);
  if (!row) {
    console.error(`check-bundle: ${file} is referenced by dist/index.html but missing from ${DIST}.`);
    process.exit(1);
  }
  return row;
});
const initialGzip = initialRows.reduce((sum, row) => sum + row.gzip, 0);
const totalGzip = rows.reduce((sum, row) => sum + row.gzip, 0);

console.log('Bundle report (gzip):');
console.log(`  ${'INITIAL (entry + preloads)'.padEnd(34)} ${String(kb(initialGzip)).padStart(8)} kB`);
for (const row of initialRows) {
  console.log(`    ${row.file.padEnd(32)} ${String(kb(row.gzip)).padStart(8)} kB`);
}
console.log('');
console.log('Lazy chunks:');
for (const row of rows) {
  if (initialRows.includes(row)) continue;
  console.log(`  ${row.file.padEnd(34)} ${String(kb(row.gzip)).padStart(8)} kB`);
}
console.log(`  ${'TOTAL JS'.padEnd(34)} ${String(kb(totalGzip)).padStart(8)} kB`);

const failures = [];
if (kb(initialGzip) > ENTRY_BUDGET_GZIP_KB) {
  failures.push(`Initial load is ${kb(initialGzip)} kB gzip (budget ${ENTRY_BUDGET_GZIP_KB} kB).`);
}
if (kb(totalGzip) > TOTAL_JS_BUDGET_GZIP_KB) {
  failures.push(`Total JS is ${kb(totalGzip)} kB gzip (budget ${TOTAL_JS_BUDGET_GZIP_KB} kB).`);
}

if (failures.length > 0) {
  console.error('\nBundle budget failed:');
  failures.forEach((failure) => console.error(`  - ${failure}`));
  process.exit(1);
}

console.log('\nBundle budget passed.');
