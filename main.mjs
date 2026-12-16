// Nested JSON flattener: native JSON.parse, null-prototype column
// index, rows kept as flat [columnIndex, cell] pairs, and one
// comma-prefilled output buffer (sparse rows are mostly commas, so
// gaps are skipped, never written). Dotted keys and nested paths
// name the same column because both build the same dotted string;
// empty objects add no column; null is an empty cell that still
// registers its column. Column order is JavaScript's default
// string sort (UTF-16 code units).
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
const rows = JSON.parse(readFileSync(inDir + '/' + name, 'utf8'));
const colIdx = Object.create(null);
const colNames = [];
const outRows = new Array(rows.length);
let cellChars = 0;
function walk(obj, prefix, row) {
  for (const key in obj) {
    const col = prefix ? prefix + '.' + key : key;
    const v = obj[key];
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      walk(v, col, row);
    } else {
      let idx = colIdx[col];
      if (idx === undefined) {
        idx = colNames.length;
        colIdx[col] = idx;
        colNames.push(col);
      }
      const cell = v === null ? ''
        : typeof v === 'string' ? v : JSON.stringify(v);
      cellChars += cell.length;
      row.push(idx, cell);
    }
  }
}
for (let r = 0; r < rows.length; r++) {
  const row = [];
  walk(rows[r], '', row);
  outRows[r] = row;
}
const sorted = colNames.slice().sort();
const pos = new Int32Array(colNames.length);
for (let p = 0; p < sorted.length; p++) pos[colIdx[sorted[p]]] = p;
const NEEDS_QUOTE = /[",\n\r]/;
function field(s) {
  return NEEDS_QUOTE.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
const header = sorted.map(field).join(',') + '\n';
const cols = colNames.length;
// Upper bound: UTF-8 is at most 3 bytes per UTF-16 unit, quoting at
// most doubles a cell plus two quotes; commas/newlines per row.
const cap = header.length * 3 + cellChars * 6
  + outRows.length * (cols + 1) + 64;
const buf = Buffer.alloc(cap, 44);
let o = buf.write(header, 0, 'utf8');
for (let r = 0; r < outRows.length; r++) {
  const row = outRows[r];
  const cnt = row.length / 2;
  for (let j = 0; j < cnt; j++) row[j * 2] = pos[row[j * 2]];
  for (let j = 1; j < cnt; j++) {
    const p = row[j * 2], s = row[j * 2 + 1];
    let q = j - 1;
    while (q >= 0 && row[q * 2] > p) {
      row[(q + 1) * 2] = row[q * 2];
      row[(q + 1) * 2 + 1] = row[q * 2 + 1];
      q--;
    }
    row[(q + 1) * 2] = p;
    row[(q + 1) * 2 + 1] = s;
  }
  if (cnt === 0) {
    o += cols > 0 ? cols - 1 : 0;
    buf[o++] = 10;
    continue;
  }
  let prev = -1;
  for (let j = 0; j < cnt; j++) {
    const p = row[j * 2], s = row[j * 2 + 1];
    o += prev < 0 ? p : p - prev;
    prev = p;
    if (NEEDS_QUOTE.test(s)) {
      buf[o++] = 34;
      o += buf.write(s.replace(/"/g, '""'), o, 'utf8');
      buf[o++] = 34;
    } else {
      o += buf.write(s, o, 'utf8');
    }
  }
  o += cols - 1 - prev;
  buf[o++] = 10;
}
writeFileSync(outDir + '/' + name.replace(/\.in$/, '.out'),
  buf.subarray(0, o));
process.exit(0);
