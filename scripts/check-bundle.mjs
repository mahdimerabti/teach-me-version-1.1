#!/usr/bin/env node
/**
 * Bundle budget gate.
 *
 * The shipped app used to ship one 1.27 MB (339 kB gzip) chunk before the login
 * screen painted. The public entry must stay small; the authenticated app is
 * loaded lazily and is allowed to be bigger.
 *
 * Run after `npm run build`.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const DIST = 'dist/assets';
const ENTRY_BUDGET_GZIP_KB = 220;
const TOTAL_JS_BUDGET_GZIP_KB = 420;

function kb(bytes) {
  return Math.round((bytes / 1024) * 10) / 10;
}

let files;
try {
  files = readdirSync(DIST).filter((file) => file.endsWith('.js'));
} catch {
  console.error(`check-bundle: ${DIST} not found. Run "npm run build" first.`);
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

const entry = rows.find((row) => /^index-.*\.js$/.test(row.file));
const totalGzip = rows.reduce((sum, row) => sum + row.gzip, 0);

console.log('Bundle report (gzip):');
for (const row of rows) {
  console.log(`  ${row.file.padEnd(34)} ${String(kb(row.gzip)).padStart(8)} kB`);
}
console.log(`  ${'TOTAL JS'.padEnd(34)} ${String(kb(totalGzip)).padStart(8)} kB`);

const failures = [];
if (!entry) {
  failures.push('No index-*.js entry chunk found — Vite output changed shape, update this gate.');
} else if (kb(entry.gzip) > ENTRY_BUDGET_GZIP_KB) {
  failures.push(`Public entry ${entry.file} is ${kb(entry.gzip)} kB gzip (budget ${ENTRY_BUDGET_GZIP_KB} kB).`);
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
