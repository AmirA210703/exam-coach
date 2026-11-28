// Content checks, run before every deploy (npm run validate):
//  - ids are unique, skills and datasets exist, every skill has enough questions
//  - every `value` question has a computed answer key that its own checker accepts
//  - every SQL reference query runs on its practice database and returns rows,
//    and ordered questions have an unambiguous order
//  - every downloadable file and database exists
//  - the generated exams fit their time limit
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import initSqlJs from 'sql.js';
import { QUESTIONS, KEYS, EXTRA_HINTS, expectedValue } from '../public/js/content/index.js';
import { SKILLS, SKILL_BY_ID, DATASETS } from '../public/js/skills.js';
import { checkValue, formatExpected, compareResults, isReadOnly } from '../public/js/check.js';
import { buildExams } from '../public/js/exams.js';
import { STREAK_TO_MASTER } from '../public/js/engine.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const verbose = process.argv.includes('--verbose');
const problems = [];
const fail = (msg) => problems.push(msg);

// ---- structure
const seen = new Set();
for (const q of QUESTIONS) {
  if (seen.has(q.id)) fail(`duplicate id ${q.id}`);
  seen.add(q.id);
  if (!DATASETS[q.dataset]) fail(`${q.id}: unknown dataset ${q.dataset}`);
  if (!q.skills?.length) fail(`${q.id}: no skills`);
  for (const s of q.skills) if (!SKILL_BY_ID[s]) fail(`${q.id}: unknown skill ${s}`);
  if (SKILL_BY_ID[q.skills[0]] && SKILL_BY_ID[q.skills[0]].area !== q.area) fail(`${q.id}: main skill is in another area`);
  if (!(q.seconds >= 30 && q.seconds <= 300)) fail(`${q.id}: seconds out of range`);
  if (!q.title || !q.prompt) fail(`${q.id}: missing title or prompt`);
  if (q.type === 'rubric') {
    if (!(q.points?.length >= 3)) fail(`${q.id}: rubric needs at least three points`);
    if (!q.model) fail(`${q.id}: rubric needs a model answer`);
  } else if (!q.method) fail(`${q.id}: missing method`);
  if (q.type !== 'rubric' && !q.hints?.length) fail(`${q.id}: no hint`);
  if (q.type === 'rubric' && q.hints?.length) fail(`${q.id}: explain questions must not have hints (they would give away the checklist)`);
  if (q.table && !KEYS.models[q.table]) fail(`${q.id}: unknown regression table ${q.table}`);
}
for (const id of Object.keys(EXTRA_HINTS)) if (!seen.has(id)) fail(`hints.js: no question with id ${id}`);
for (const s of SKILLS) {
  const n = QUESTIONS.filter((q) => q.skills.includes(s.id)).length;
  const main = QUESTIONS.filter((q) => q.skills[0] === s.id).length;
  if (n < STREAK_TO_MASTER) fail(`skill ${s.id} has only ${n} questions`);
  if (verbose) console.log(`  ${s.id.padEnd(12)} ${String(main).padStart(2)} main, ${String(n).padStart(2)} total`);
}

// ---- value questions
for (const q of QUESTIONS.filter((x) => x.type === 'value')) {
  const expected = expectedValue(q);
  if (expected === undefined || expected === null) { fail(`${q.id}: no key ${q.answer.key}`); continue; }
  const typed = q.answer.kind === 'percent' ? `${expected}%` : String(expected);
  if (!checkValue(typed, expected, q.answer).ok) fail(`${q.id}: checker rejects its own answer ${typed}`);
  if (q.answer.kind !== 'text' && q.answer.kind !== 'code' && q.answer.kind !== 'date') {
    const off = Number(expected) === 0 ? 5 : Number(expected) * 1.07 + 3;
    if (checkValue(String(off), expected, q.answer).ok) fail(`${q.id}: checker accepts a wrong answer ${off}`);
  }
  if (verbose) console.log(`  ${q.id.padEnd(22)} ${formatExpected(expected, q.answer)}`);
}

// ---- files
for (const [id, d] of Object.entries(DATASETS)) {
  for (const f of [d.file, ...(d.also ?? [])].filter(Boolean)) {
    const where = d.db ? path.join(root, 'public', 'data', f) : path.join(root, 'public', 'files', f);
    if (!existsSync(where)) fail(`dataset ${id}: file missing ${path.relative(root, where)}`);
  }
  if (d.db && !existsSync(path.join(root, 'public', 'data', d.db + '.gz'))) fail(`dataset ${id}: ${d.db}.gz missing`);
}

// ---- SQL questions
const SQL = await initSqlJs();
const dbs = new Map();
const open = (file) => {
  if (!dbs.has(file)) dbs.set(file, new SQL.Database(readFileSync(path.join(root, 'public', 'data', file))));
  return dbs.get(file);
};
const run = (db, sql) => {
  const res = db.exec(sql);
  return res.length ? { columns: res[0].columns, rows: res[0].values } : { columns: [], rows: [] };
};
for (const q of QUESTIONS.filter((x) => x.type === 'sql')) {
  const file = DATASETS[q.dataset]?.db;
  if (!file) { fail(`${q.id}: dataset has no database`); continue; }
  const gate = isReadOnly(q.solution);
  if (!gate.ok) { fail(`${q.id}: reference query rejected: ${gate.message}`); continue; }
  let ref;
  try { ref = run(open(file), gate.sql); } catch (e) { fail(`${q.id}: ${e.message}`); continue; }
  if (ref.rows.length === 0) fail(`${q.id}: reference query returns no rows`);
  if (ref.rows.length > 400) fail(`${q.id}: reference query returns ${ref.rows.length} rows (too many to review)`);
  if (!compareResults(ref, ref, q).ok) fail(`${q.id}: result does not match itself`);
  if (q.ordered && ref.rows.length > 1) {
    // an ordered question must not depend on how ties happen to come out:
    // reversing the rows has to be detected as a different answer
    const reversed = { columns: ref.columns, rows: [...ref.rows].reverse() };
    if (compareResults(reversed, ref, q).ok) fail(`${q.id}: ordered question but reversed rows still match`);
    const keyOf = (r) => JSON.stringify(r);
    if (new Set(ref.rows.map(keyOf)).size !== ref.rows.length) fail(`${q.id}: ordered question has duplicate rows`);
  }
  if (verbose) console.log(`  ${q.id.padEnd(22)} ${ref.rows.length} row(s) x ${ref.columns.length}: ${JSON.stringify(ref.rows.slice(0, 2)).slice(0, 110)}`);
}

// ---- exams
const exams = buildExams(QUESTIONS);
const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
for (const e of exams) {
  const total = e.questionIds.reduce((s, id) => s + byId.get(id).seconds, 0);
  if (e.kind === 'manipulation' && (total > e.seconds || total < e.seconds * 0.6)) fail(`${e.id}: ${total}s of questions for a ${e.seconds}s exam`);
  if (e.kind === 'interpretation' && e.questionIds.length !== 4) fail(`${e.id}: needs four questions`);
  if (new Set(e.questionIds).size !== e.questionIds.length) fail(`${e.id}: repeated question`);
}

const count = (t) => QUESTIONS.filter((q) => q.type === t).length;
console.log(`${QUESTIONS.length} questions (${count('value')} value, ${count('sql')} SQL, ${count('rubric')} explain), ${SKILLS.length} skills, ${exams.length} exams.`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):`);
  for (const p of problems) console.error('  - ' + p);
  process.exit(1);
}
console.log('All content checks passed.');
