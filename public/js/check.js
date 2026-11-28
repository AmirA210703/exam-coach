// Answer checking. Pure functions: typed values against an answer key, and
// a student's SQL result set against the reference result set.

/** Every number a typed string could reasonably mean ("1.234,5", "1,234.5", "7,84 %", "$3 264"). */
export function numberReadings(input) {
  let s = String(input).trim().replace(/[\s $€%]|kr\.?|usd|dkk/gi, '');
  if (s.startsWith('(') && s.endsWith(')')) s = '-' + s.slice(1, -1);
  if (!/^[-+]?[\d.,]+$/.test(s) || !/\d/.test(s)) return [];
  const out = new Set();
  const add = (t) => { const n = Number(t); if (Number.isFinite(n)) out.add(n); };
  const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
  if (dots && commas) {
    // the separator that comes last is the decimal mark
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) add(s.replace(/\./g, '').replace(',', '.'));
    else add(s.replace(/,/g, ''));
  } else if (dots + commas === 0) {
    add(s);
  } else {
    const sep = dots ? '.' : ',';
    const count = dots || commas;
    const groups = s.replace(/^[-+]/, '').split(sep);
    const looksGrouped = groups.slice(1).every((g) => g.length === 3) && groups[0].length <= 3 && groups[0].length > 0;
    if (count > 1) {
      if (looksGrouped) add(s.split(sep).join(''));
    } else {
      add(s.replace(sep, '.'));                    // decimal mark
      if (looksGrouped) add(s.replace(sep, ''));   // or thousands separator
    }
  }
  return [...out];
}

const norm = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ').replace(/[.!]+$/, '');

function dateForms(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const forms = new Set();
  const pad = (n) => String(n).padStart(2, '0');
  for (const [a, b] of [[d, m], [m, d]]) {
    for (const A of [String(a), pad(a)]) for (const B of [String(b), pad(b)]) {
      forms.add(`${A}/${B}/${y}`); forms.add(`${y}/${A}/${B}`);
    }
  }
  for (const M of [String(m), pad(m)]) for (const D of [String(d), pad(d)]) forms.add(`${y}/${M}/${D}`);
  return forms;
}

/**
 * Check a typed answer. `expected` is the key value, `spec` the question's answer spec.
 * Returns { ok, empty } - `empty` when nothing usable was typed.
 */
export function checkValue(input, expected, spec) {
  const raw = String(input ?? '').trim();
  if (!raw) return { ok: false, empty: true };
  const kind = spec.kind;
  if (kind === 'text') {
    const wanted = [expected, ...(spec.accept ?? [])].map(norm);
    return { ok: wanted.includes(norm(raw)) };
  }
  if (kind === 'code') {
    const strip = (s) => norm(s).replace(/^0+(?=\d)/, '');
    return { ok: strip(raw) === strip(expected) };
  }
  if (kind === 'date') {
    const cleaned = raw.replace(/[.\-\s]+/g, '/').replace(/\/+$/, '').split('/').slice(0, 3).join('/');
    return { ok: dateForms(expected).has(cleaned) };
  }
  const readings = numberReadings(raw);
  if (readings.length === 0) return { ok: false, invalid: true };
  const target = Number(expected);
  if (kind === 'int') return { ok: readings.some((n) => n === target) };
  const tol = spec.tol ?? 0.01;
  let ok = readings.some((n) => Math.abs(n - target) <= tol + 1e-9);
  // a percentage may also be typed as a fraction: 0.0784 for 7.84%
  if (!ok && kind === 'percent' && !/%/.test(raw)) ok = readings.some((n) => Math.abs(n * 100 - target) <= tol + 1e-9);
  return { ok };
}

/** How the expected answer is shown once revealed. */
export function formatExpected(expected, spec) {
  if (spec.kind === 'percent') return `${expected}%`;
  if ((spec.kind === 'number' || spec.kind === 'int') && typeof expected === 'number') {
    // no thousands separator below 10,000, so a year reads as 2017 rather than 2,017
    return expected.toLocaleString('en-US', { maximumFractionDigits: 4, useGrouping: Math.abs(expected) >= 10000 });
  }
  return String(expected);
}

// ---------- SQL result sets ----------
// A result is { columns: string[], rows: any[][] }.

function cellKey(v, tol) {
  if (v === null || v === undefined) return '\u0000null';
  if (typeof v === 'number') {
    // snap to a grid twice as fine as the tolerance so nearly-equal numbers sort together
    const step = Math.max(tol, 1e-9);
    return 'n' + Math.round(v / step);
  }
  const s = String(v).trim();
  // numbers returned as text (e.g. strftime) compare as text
  return 's' + s;
}

function cellsEqual(a, b, tol) {
  if (a === null || a === undefined || b === null || b === undefined) return a == null && b == null;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= tol + 1e-9;
  if (typeof a === 'number' || typeof b === 'number') {
    const x = Number(a), y = Number(b);
    return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= tol + 1e-9;
  }
  return String(a).trim() === String(b).trim();
}

function rowsEqual(a, b, tol) {
  return a.length === b.length && a.every((v, i) => cellsEqual(v, b[i], tol));
}

function sortRows(rows, tol) {
  return rows.map((r) => ({ r, k: r.map((v) => cellKey(v, tol)).join('\u0001') })).sort((x, y) => (x.k < y.k ? -1 : x.k > y.k ? 1 : 0)).map((x) => x.r);
}

function sameMultiset(a, b, tol) {
  if (a.length !== b.length) return false;
  const left = sortRows(a, tol), pool = sortRows(b, tol);
  // sorted order can differ slightly at tolerance boundaries, so match greedily within a small window
  const used = new Array(pool.length).fill(false);
  for (let i = 0; i < left.length; i++) {
    let found = -1;
    for (let j = Math.max(0, i - 25); j < Math.min(pool.length, i + 26); j++) {
      if (!used[j] && rowsEqual(left[i], pool[j], tol)) { found = j; break; }
    }
    if (found < 0) {
      for (let j = 0; j < pool.length; j++) if (!used[j] && rowsEqual(left[i], pool[j], tol)) { found = j; break; }
    }
    if (found < 0) return false;
    used[found] = true;
  }
  return true;
}

/** All orderings of 0..n-1, identity first. */
function permutations(n) {
  const out = [];
  const walk = (prefix, rest) => {
    if (rest.length === 0) out.push(prefix);
    rest.forEach((x, i) => walk([...prefix, x], [...rest.slice(0, i), ...rest.slice(i + 1)]));
  };
  walk([], [...Array(n).keys()]);
  return out;
}

/**
 * Compare a student's result with the reference result.
 * Returns { ok, message } where message explains the first difference found.
 */
export function compareResults(student, reference, { ordered = false, tol = 0.006 } = {}) {
  const sc = student.columns.length, rc = reference.columns.length;
  if (sc !== rc) {
    return { ok: false, message: `Your query returns ${sc} column${sc === 1 ? '' : 's'}; the question asks for ${rc} (${reference.columns.join(', ')}).` };
  }
  const sr = student.rows.length, rr = reference.rows.length;
  if (sr !== rr) {
    return { ok: false, message: `Your query returns ${sr.toLocaleString('en-US')} row${sr === 1 ? '' : 's'}; the expected result has ${rr.toLocaleString('en-US')}.` };
  }
  if (ordered) {
    const firstDiff = student.rows.findIndex((row, i) => !rowsEqual(row, reference.rows[i], tol));
    if (firstDiff < 0) return { ok: true, message: 'Your result matches the expected result, row for row.' };
    if (sameMultiset(student.rows, reference.rows, tol)) {
      return { ok: false, message: `You have the right rows but in the wrong order (first difference in row ${firstDiff + 1}). Check ORDER BY and its direction.` };
    }
    return { ok: false, message: `The number of rows is right but the values differ, starting in row ${firstDiff + 1}.` };
  }
  if (sameMultiset(student.rows, reference.rows, tol)) return { ok: true, message: 'Your result matches the expected result.' };
  // Same shape, different values: is it only the column order?
  if (rc > 1 && rc <= 4 && sr <= 2000) {
    for (const order of permutations(rc).slice(1)) {
      const moved = student.rows.map((row) => order.map((i) => row[i]));
      if (sameMultiset(moved, reference.rows, tol)) {
        return { ok: false, message: `The values are right but the columns are in a different order than asked (${reference.columns.join(', ')}).` };
      }
    }
  }
  return { ok: false, message: sr === 1 ? 'Your query returns one row, as expected, but with a different value.' : 'The number of rows is right but some values differ from the expected result.' };
}

/** Only read-only statements are run against the practice databases. */
export function isReadOnly(sql) {
  const stripped = sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/;+\s*$/, '');
  if (!stripped) return { ok: false, message: 'Write a query first.' };
  if (stripped.includes(';')) return { ok: false, message: 'Run one statement at a time (remove the extra semicolon).' };
  if (!/^(select|with|pragma\s+table_info|explain)\b/i.test(stripped)) {
    return { ok: false, message: 'Only SELECT queries can be run here. The practice database is read-only.' };
  }
  return { ok: true, sql: stripped };
}
