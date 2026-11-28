// The question component: renders one question, checks the answer and reports a score.
// Used in two ways:
//   mountQuestion - practice: immediate feedback, hints, model explanation
//   examQuestion  - exam: collect the answer now, review everything after hand-in

import { h, clear, clock, resultTable } from './dom.js';
import { KEYS, expectedValue } from './content/index.js';
import { SKILL_BY_ID, DATASETS, AREAS } from './skills.js';
import { checkValue, formatExpected, compareResults, isReadOnly } from './check.js';
import { openDb, runQuery, schemaOf } from './sqlrunner.js';

/** Intervals started by the current view; the router clears them on navigation. */
export const timers = new Set();
export function every(ms, fn) {
  const id = setInterval(fn, ms);
  timers.add(id);
  return () => { clearInterval(id); timers.delete(id); };
}

const areaName = (id) => AREAS.find((a) => a.id === id).name;
const PLACEHOLDER = { int: 'a whole number', number: 'a number', percent: 'a percentage, e.g. 12.34', text: 'your answer', code: 'e.g. 004', date: 'YYYY-MM-DD' };

export function regressionTable(id) {
  const m = KEYS.models[id];
  const num = (x, d) => x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  const p = (x) => (x < 0.0001 ? '< 0.0001' : x.toFixed(4));
  return h('figure', { class: 'regression' },
    h('figcaption', null, h('strong', null, 'Regression output. '), m.desc),
    h('div', { class: 'reg-stats' },
      h('span', null, 'Observations ', h('b', null, m.n)),
      h('span', null, 'R-squared ', h('b', null, m.r2.toFixed(4))),
      h('span', null, 'Adjusted R-squared ', h('b', null, m.adjr2.toFixed(4))),
      h('span', null, 'Standard error ', h('b', null, num(m.se, 2)))),
    h('div', { class: 'table-wrap' },
      h('table', { class: 'result' },
        h('thead', null, h('tr', null, ['', 'Coefficient', 'Std. error', 't Stat', 'P-value'].map((c) => h('th', null, c)))),
        h('tbody', null, m.rows.map((r) => h('tr', null,
          h('th', { scope: 'row' }, r.term), h('td', null, num(r.coef, 4)), h('td', null, num(r.se, 4)),
          h('td', null, r.t.toFixed(2)), h('td', null, p(r.p))))))));
}

export function questionMeta(q) {
  return h('div', { class: 'chips' },
    h('span', { class: `chip area-${q.area}` }, areaName(q.area)),
    q.skills.map((s) => h('span', { class: 'chip' }, SKILL_BY_ID[s].name)),
    h('span', { class: 'chip quiet' }, `Exam pace ${clock(q.seconds)}`));
}

export function fileLinks(datasetId) {
  const d = DATASETS[datasetId];
  if (!d.file) return null;
  const dir = d.db ? 'data' : 'files';
  const files = [d.file, ...(d.also ?? [])];
  const box = h('div', { class: 'files' },
    h('span', { class: 'files-label' }, d.db ? 'Database' : files.length > 1 ? 'Data files' : 'Data file'),
    files.map((f) => h('a', { class: 'file', href: `${dir}/${f}`, download: f }, f)),
    h('span', { class: 'muted small' }, d.note));
  if (!d.reduced) return box;
  return h('div', null, box, h('p', { class: 'reduced', role: 'note' },
    h('b', null, 'Reduced data set. '),
    `This database is smaller than the one in the course, so that it can run in your browser. ${d.reduced} `,
    'The tables and columns are the same, but the numbers you get here differ from the full course file. If you work in your own SQL tool, download this copy so your results match.'));
}

function questionBody(q) {
  return [
    h('h2', { class: 'q-title' }, q.title),
    questionMeta(q),
    h('div', { class: 'prompt', html: q.prompt }),
    q.table ? regressionTable(q.table) : null,
    fileLinks(q.dataset),
  ];
}

function methodPanel(q) {
  return h('div', { class: 'method' },
    h('h3', null, 'How to explain it at the exam'),
    h('div', { html: q.method }));
}

// ---------- SQL workbench (shared by practice and exam) ----------

function sqlWorkbench(q, { onRun } = {}) {
  const file = DATASETS[q.dataset].db;
  const area = h('textarea', { class: 'sql', rows: 5, spellcheck: 'false', placeholder: 'SELECT ...', 'aria-label': 'Your SQL query' });
  const output = h('div', { class: 'sql-output', 'aria-live': 'polite' });
  const schemaBox = h('div', { class: 'schema-body' }, h('p', { class: 'muted' }, 'Loading the database...'));
  let schemaLoaded = false;

  async function loadSchema() {
    if (schemaLoaded) return;
    schemaLoaded = true;
    try {
      const db = await openDb(file);
      clear(schemaBox).append(...schemaOf(db).map((t) => h('div', { class: 'schema-table' },
        h('b', null, t.name), h('span', null, t.columns.map((c) => c.name).join(', ')))));
    } catch (e) {
      schemaLoaded = false;
      clear(schemaBox).append(h('p', { class: 'bad' }, e.message));
    }
  }

  /** Runs the student's query. Returns { result } or { error }. */
  async function execute() {
    const gate = isReadOnly(area.value);
    if (!gate.ok) return { error: gate.message };
    clear(output).append(h('p', { class: 'muted' }, 'Running...'));
    try {
      const db = await openDb(file);
      const result = runQuery(db, gate.sql);
      return { result, db };
    } catch (e) {
      return { error: `SQLite: ${e.message}` };
    }
  }

  async function runOnly() {
    const out = await execute();
    clear(output);
    if (out.error) output.append(h('p', { class: 'bad' }, out.error));
    else output.append(h('p', { class: 'label' }, 'Your result'), resultTable(out.result));
    onRun?.(out);
  }

  area.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runOnly(); }
  });

  const schema = h('details', { class: 'schema', ontoggle: (e) => e.target.open && loadSchema() },
    h('summary', null, `Tables and columns in ${file}`), schemaBox);
  const runButton = h('button', { class: 'btn', type: 'button', onclick: runOnly }, 'Run query');
  return { area, output, schema, runButton, execute, file, node: h('div', { class: 'workbench' }, schema, area) };
}

async function referenceResult(q) {
  const db = await openDb(DATASETS[q.dataset].db);
  return runQuery(db, q.solution);
}

// ---------- practice ----------

/**
 * Render a question for practice. `onDone(score)` is called once, when the question
 * is answered correctly, revealed, or (for explain questions) self-scored.
 */
export function mountQuestion(root, q, { onDone } = {}) {
  clear(root);
  const feedback = h('div', { class: 'feedback', 'aria-live': 'polite' });
  const solution = h('div', { class: 'solution' });
  const hintBox = h('div', { class: 'hints' });
  let tries = 0, hints = 0, done = false;

  const started = Date.now();
  const pace = h('span', { class: 'pace' });
  const tick = () => {
    const sec = (Date.now() - started) / 1000;
    pace.textContent = `${clock(sec)} of ${clock(q.seconds)}`;
    pace.classList.toggle('over', sec > q.seconds);
  };
  tick();
  const stop = every(1000, () => (done ? stop() : tick()));

  function finish(correct, extra) {
    if (done) return;
    done = true;
    const score = extra?.score ?? (correct ? (tries <= 1 && hints === 0 ? 1 : 0.5) : 0);
    root.querySelectorAll('input, textarea, .actions button').forEach((el) => { el.disabled = true; });
    onDone?.(score);
  }

  function showHint(button) {
    if (hints >= q.hints.length) return;
    hintBox.append(h('p', { class: 'hint' }, h('b', null, `Hint ${hints + 1}. `), q.hints[hints]));
    hints += 1;
    if (hints >= q.hints.length) button.remove();
    else button.textContent = `Another hint (${q.hints.length - hints} left)`;
  }
  const hintButton = () => (q.hints?.length
    ? h('button', { class: 'btn ghost', type: 'button', onclick: (e) => showHint(e.currentTarget) }, q.hints.length > 1 ? `Hint (${q.hints.length})` : 'Hint')
    : null);
  const verdict = (ok, text) => clear(feedback).append(h('p', { class: ok ? 'good' : 'bad' }, text));
  const halfNote = () => (tries > 1 || hints > 0 ? ' It counts as half on your scorecard because it took a hint or a second try.' : '');

  let controls;
  if (q.type === 'value') {
    const expected = expectedValue(q);
    const input = h('input', { class: 'answer', type: 'text', autocomplete: 'off', placeholder: PLACEHOLDER[q.answer.kind], 'aria-label': 'Your answer' });
    const reveal = () => solution.append(h('p', { class: 'answer-line' }, 'Answer: ', h('b', null, formatExpected(expected, q.answer))), methodPanel(q));
    const check = () => {
      if (done) return;
      const res = checkValue(input.value, expected, q.answer);
      if (res.empty) return verdict(false, 'Type an answer first.');
      if (res.invalid) return verdict(false, 'That does not look like a number.');
      tries += 1;
      if (res.ok) { verdict(true, `Correct.${halfNote()}`); finish(true); reveal(); } else verdict(false, tries === 1 ? 'Not yet. Check your method and try again.' : 'Still not right. Try again, open a hint, or look at the answer.');
    };
    input.addEventListener('keydown', (e) => e.key === 'Enter' && check());
    controls = [
      h('div', { class: 'answer-row' }, input, h('button', { class: 'btn primary', type: 'button', onclick: check }, 'Check answer')),
      h('div', { class: 'actions' }, hintButton(),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { verdict(false, 'Answer shown. This one counts as a miss, and the scorecard will bring the skill back.'); finish(false); reveal(); } }, 'Show answer')),
    ];
  } else if (q.type === 'sql') {
    const bench = sqlWorkbench(q);
    const reveal = async () => {
      solution.append(h('p', { class: 'label' }, 'Reference query'), h('pre', { class: 'code' }, q.solution));
      try { solution.append(h('p', { class: 'label' }, 'Expected result'), resultTable(await referenceResult(q), 8)); } catch { /* the query text is enough */ }
      solution.append(methodPanel(q));
    };
    const check = async () => {
      if (done) return;
      const out = await bench.execute();
      clear(bench.output);
      if (out.error) return verdict(false, out.error);
      bench.output.append(h('p', { class: 'label' }, 'Your result'), resultTable(out.result));
      let cmp;
      try { cmp = compareResults(out.result, await referenceResult(q), q); } catch (e) { return verdict(false, e.message); }
      tries += 1;
      if (cmp.ok) { verdict(true, `Correct. ${cmp.message}${halfNote()}`); finish(true); reveal(); } else verdict(false, cmp.message);
    };
    controls = [
      bench.node,
      h('div', { class: 'actions' }, bench.runButton,
        h('button', { class: 'btn primary', type: 'button', onclick: check }, 'Check answer'), hintButton(),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { verdict(false, 'Solution shown. This one counts as a miss, and the scorecard will bring the skill back.'); finish(false); reveal(); } }, 'Show solution')),
      h('p', { class: 'muted small' }, 'Run query shows your result without grading it (Ctrl+Enter). Check answer compares it with the expected result.'),
      bench.output,
    ];
  } else {
    controls = rubricControls(q, { onScore: (score) => finish(score >= 0.8, { score }), solution });
  }

  root.append(h('article', { class: 'question' },
    h('div', { class: 'q-top' }, h('span', { class: 'muted small' }, 'Time on this question '), pace),
    ...questionBody(q), ...controls, hintBox, feedback, solution));
}

/** Explain-it question: commit to an answer first, then score it against the checklist. */
function rubricControls(q, { onScore, solution }) {
  const text = h('textarea', { class: 'essay', rows: 5, placeholder: 'Write your answer the way you would say it to the examiner...', 'aria-label': 'Your answer' });
  const aloud = h('input', { type: 'checkbox', id: `aloud-${q.id}` });
  const compare = h('button', { class: 'btn primary', type: 'button', disabled: true }, 'Compare with the model answer');
  const ready = () => { compare.disabled = !(text.value.trim().length >= 20 || aloud.checked); };
  text.addEventListener('input', ready);
  aloud.addEventListener('change', ready);
  compare.addEventListener('click', () => {
    compare.disabled = true; text.disabled = true; aloud.disabled = true;
    const boxes = q.points.map((p, i) => h('label', { class: 'point' }, h('input', { type: 'checkbox', dataset: { i } }), h('span', null, p)));
    const save = h('button', { class: 'btn primary', type: 'button' }, 'Save my score');
    const tally = h('span', { class: 'muted' }, `0 of ${q.points.length} points`);
    const count = () => boxes.filter((b) => b.firstChild.checked).length;
    boxes.forEach((b) => b.firstChild.addEventListener('change', () => { tally.textContent = `${count()} of ${q.points.length} points`; }));
    save.addEventListener('click', () => {
      save.disabled = true;
      boxes.forEach((b) => { b.firstChild.disabled = true; });
      const score = count() / q.points.length;
      tally.textContent = `${count()} of ${q.points.length} points saved` + (score >= 0.8 ? ': counts as a pass.' : ': below the 80% needed for a pass.');
      onScore(score);
    });
    solution.append(
      h('div', { class: 'method' }, h('h3', null, 'Model answer'), h('div', { html: q.model })),
      h('div', { class: 'checklist' },
        h('h3', null, 'Which of these points did your answer make?'),
        h('p', { class: 'muted small' }, 'Tick only what you actually said or wrote. The scorecard is only useful if it is honest.'),
        ...boxes, h('div', { class: 'actions' }, save, tally)));
  });
  return [
    text,
    h('label', { class: 'aloud', for: aloud.id }, aloud, ' I answered out loud instead of writing'),
    h('div', { class: 'actions' }, compare),
    h('p', { class: 'muted small' }, 'The model answer stays hidden until you have committed to your own. Reading an answer feels like knowing it; producing one shows whether you do.'),
  ];
}

// ---------- exam ----------

/**
 * Render a question for an exam. Returns { node, review() } where review() locks the
 * inputs and resolves to { node, score() } - score() is live for explain questions
 * because the student ticks the checklist after hand-in.
 */
export function examQuestion(q, number) {
  const head = h('h3', { class: 'q-title' }, `${number}. ${q.title}`);
  const common = [head, questionMeta(q), h('div', { class: 'prompt', html: q.prompt }), q.table ? regressionTable(q.table) : null];
  let input, bench, aloud;
  let controls;
  if (q.type === 'value') {
    input = h('input', { class: 'answer', type: 'text', autocomplete: 'off', placeholder: PLACEHOLDER[q.answer.kind], 'aria-label': `Answer to question ${number}` });
    controls = [h('div', { class: 'answer-row' }, input)];
  } else if (q.type === 'sql') {
    bench = sqlWorkbench(q);
    controls = [bench.node, h('div', { class: 'actions' }, bench.runButton), bench.output];
  } else {
    input = h('textarea', { class: 'essay', rows: 4, placeholder: 'Key points of your answer (or answer out loud and tick the box)...', 'aria-label': `Answer to question ${number}` });
    aloud = h('input', { type: 'checkbox', id: `aloud-${q.id}` });
    controls = [input, h('label', { class: 'aloud', for: aloud.id }, aloud, ' I answered out loud')];
  }
  const node = h('article', { class: 'question exam-q' }, ...common, ...controls);

  async function review() {
    node.querySelectorAll('input, textarea, button').forEach((el) => { el.disabled = true; });
    const box = h('div', { class: 'solution' });
    node.append(box);
    const mark = (ok, text) => box.append(h('p', { class: ok ? 'good' : 'bad' }, text));
    if (q.type === 'value') {
      const expected = expectedValue(q);
      const res = checkValue(input.value, expected, q.answer);
      mark(res.ok, res.ok ? 'Correct.' : res.empty ? 'No answer given.' : 'Not correct.');
      box.append(h('p', { class: 'answer-line' }, 'Answer: ', h('b', null, formatExpected(expected, q.answer))), methodPanel(q));
      return { node, score: () => (res.ok ? 1 : 0) };
    }
    if (q.type === 'sql') {
      let ok = false, message = 'No query written.';
      if (bench.area.value.trim()) {
        const out = await bench.execute();
        clear(bench.output);
        if (out.error) message = out.error;
        else {
          bench.output.append(h('p', { class: 'label' }, 'Your result'), resultTable(out.result, 6));
          try { ({ ok, message } = compareResults(out.result, await referenceResult(q), q)); } catch (e) { message = e.message; }
        }
      }
      mark(ok, ok ? `Correct. ${message}` : message);
      box.append(h('p', { class: 'label' }, 'Reference query'), h('pre', { class: 'code' }, q.solution), methodPanel(q));
      return { node, score: () => (ok ? 1 : 0) };
    }
    const answered = input.value.trim().length > 0 || aloud.checked;
    const boxes = q.points.map((p) => h('label', { class: 'point' }, h('input', { type: 'checkbox', disabled: !answered }), h('span', null, p)));
    box.append(
      h('div', { class: 'method' }, h('h3', null, 'Model answer'), h('div', { html: q.model })),
      h('div', { class: 'checklist' },
        h('h3', null, answered ? 'Tick the points your answer made' : 'No answer given: scored as 0'), ...boxes));
    return { node, score: () => boxes.filter((b) => b.firstChild.checked).length / q.points.length, self: answered };
  }
  return { node, review };
}
