import { h, clear, clock, ago } from './dom.js';
import { QUESTIONS, QUESTION_BY_ID } from './content/index.js';
import { SKILLS, SKILL_BY_ID, AREAS, DATASETS } from './skills.js';
import { indexQuestions, scorecard, readiness, pickNext, skillStats, STATUS, PASS, STREAK_TO_MASTER, REVIEW_DAYS } from './engine.js';
import { buildExams } from './exams.js';
import { store } from './store.js';
import { mountQuestion, examQuestion, fileLinks, timers, every } from './question.js';

const INDEX = indexQuestions(QUESTIONS);
const EXAMS = buildExams(QUESTIONS);
const EXAM_BY_ID = new Map(EXAMS.map((e) => [e.id, e]));
const main = document.getElementById('main');
const pct = (x) => `${Math.round(x * 100)}%`;
const card = () => scorecard(SKILLS, store.attempts(), INDEX, Date.now());
const go = (hash) => { location.hash = hash; };
const link = (href, text, cls = '') => h('a', { href, class: cls }, text);

// ---------- shared pieces ----------

function statusPill(status) {
  return h('span', { class: `pill st-${status}` }, STATUS[status].label);
}

function streakDots(row) {
  if (row.status === 'new') return h('span', { class: 'muted small' }, `0 of ${row.need}`);
  const filled = Math.min(row.streak, row.need);
  return h('span', { class: 'dots', title: `${filled} of ${row.need} passes in a row` },
    Array.from({ length: row.need }, (_, i) => h('i', { class: i < filled ? 'on' : '' })));
}

function meter(value, cls = '') {
  return h('div', { class: `meter ${cls}`, role: 'img', 'aria-label': `${pct(value)}` }, h('i', { style: `width:${Math.round(value * 100)}%` }));
}

/** One sentence per skill a just-finished attempt moved. */
function scorecardNote(q, before) {
  const now = Date.now();
  return q.skills.map((id) => {
    const after = skillStats(id, store.attempts(), INDEX, now);
    const was = before.get(id);
    const name = SKILL_BY_ID[id].name;
    let text;
    if (after.status === 'mastered' && was.status !== 'mastered') text = was.status === 'review' ? `still mastered. Next check in ${Math.round(after.dueIn / 86400000)} days.` : 'mastered. It will now rarely come up, until a check is due.';
    else if (after.status === 'mastered') text = 'mastered.';
    else if (after.streak > 0) text = `${after.streak} of ${after.need} passes in a row.`;
    else if (was.status === 'mastered' || was.status === 'review') text = 'no longer mastered. It is back in your training.';
    else text = `0 of ${after.need} passes in a row. It stays in your training.`;
    return h('li', null, h('b', null, name), ': ', statusPill(after.status), ' ', text);
  });
}

function snapshot(q) {
  const now = Date.now();
  return new Map(q.skills.map((id) => [id, skillStats(id, store.attempts(), INDEX, now)]));
}

// ---------- home ----------

function viewHome() {
  const rows = card();
  const ready = readiness(rows);
  const tried = rows.filter((r) => r.status !== 'new').length;
  const weakest = rows.filter((r) => r.status === 'learning' || r.status === 'building').sort((a, b) => a.mastery - b.mastery).slice(0, 3);
  const due = rows.filter((r) => r.status === 'review');

  const summary = tried === 0
    ? h('p', { class: 'lead' }, 'You have not answered anything yet. Start training and the scorecard will work out where your time is best spent.')
    : h('p', { class: 'lead' }, `You have mastered ${ready.all.mastered} of ${ready.all.total} exam skills. `,
      weakest.length ? `Your next gains are in ${weakest.map((w) => w.name.toLowerCase()).join(', ')}.` : due.length ? 'Some mastered skills are due for a quick check.' : 'Keep going with the skills you have not tried yet.');

  main.append(
    h('section', { class: 'hero' },
      h('h1', null, 'Practise what you cannot do yet'),
      h('p', { class: 'sub' }, 'Practice questions and timed exams for Data Analytics in Accounting, built from the course cases. A scorecard tracks each exam skill and sends you the questions you need, not the ones you already know.'),
      summary,
      h('div', { class: 'actions' },
        link('#/train', tried ? 'Continue training' : 'Start training', 'btn primary big'),
        link('#/scorecard', 'See my scorecard', 'btn big'))),
    h('section', { class: 'grid3' },
      AREAS.map((a) => {
        const r = ready.areas[a.id];
        return h('a', { class: 'tile', href: `#/train/${a.id}` },
          h('span', { class: `chip area-${a.id}` }, a.exam),
          h('h3', null, a.name),
          meter(r.level, `area-${a.id}`),
          h('p', { class: 'muted small' }, `${r.mastered} of ${r.total} skills mastered`),
          h('span', { class: 'tile-go' }, `Train ${a.name}`));
      })),
    h('section', { class: 'grid3' },
      h('a', { class: 'tile', href: '#/exams' }, h('h3', null, 'Timed practice exams'),
        h('p', { class: 'muted' }, `${EXAMS.filter((e) => e.kind === 'manipulation').length} data manipulation exams (8 minutes, Excel and SQL) and ${EXAMS.filter((e) => e.kind === 'interpretation').length} data interpretation exams (5 minutes, four regression questions).`),
        h('span', { class: 'tile-go' }, 'Choose an exam')),
      h('a', { class: 'tile', href: '#/questions' }, h('h3', null, 'Question bank'),
        h('p', { class: 'muted' }, `All ${QUESTIONS.length} questions, filtered by subject, skill, data file or by what you have missed.`),
        h('span', { class: 'tile-go' }, 'Browse questions')),
      h('a', { class: 'tile', href: '#/about' }, h('h3', null, 'How it works'),
        h('p', { class: 'muted' }, 'How answers are checked, how the scorecard decides you have mastered a skill, and where your data is kept.'),
        h('span', { class: 'tile-go' }, 'Read the method'))));
}

// ---------- train ----------

const session = { avoid: [] };

function viewTrain(scope) {
  const area = AREAS.find((a) => a.id === scope);
  const skill = SKILL_BY_ID[scope];
  const opts = area ? { areas: [area.id] } : skill ? { skillIds: [skill.id] } : {};
  const title = skill ? `Training: ${skill.name}` : area ? `Training: ${area.name}` : 'Training: all skills';

  const tabs = h('nav', { class: 'tabs', 'aria-label': 'Training scope' },
    link('#/train', 'All skills', !scope ? 'on' : ''),
    AREAS.map((a) => link(`#/train/${a.id}`, a.name, scope === a.id ? 'on' : '')));
  const why = h('div', { class: 'why' });
  const slot = h('div');
  const after = h('div', { class: 'after' });
  main.append(h('h1', null, title), tabs, why, slot, after);

  function next() {
    clear(after);
    const pick = pickNext(SKILLS, store.attempts(), INDEX, Date.now(), { ...opts, avoid: session.avoid });
    if (!pick) { slot.append(h('p', null, 'No questions match.')); return; }
    const q = pick.question;
    session.avoid = [q.id, ...session.avoid].slice(0, 6);
    clear(why).append(h('p', null, h('b', null, 'Why this question? '), pick.reason));
    const before = snapshot(q);
    mountQuestion(slot, q, {
      onDone(score) {
        store.addAttempt(q.id, score, 'train');
        after.append(
          h('div', { class: 'note' }, h('p', { class: 'label' }, 'Scorecard update'), h('ul', null, scorecardNote(q, before))),
          h('div', { class: 'actions' },
            h('button', { class: 'btn primary big', type: 'button', onclick: () => { next(); window.scrollTo({ top: 0 }); } }, 'Next question'),
            link('#/scorecard', 'See my scorecard', 'btn')));
      },
    });
  }
  next();
}

// ---------- scorecard ----------

function viewScorecard() {
  const rows = card();
  const ready = readiness(rows);
  const attempts = store.attempts();

  main.append(
    h('h1', null, 'My scorecard'),
    h('p', { class: 'sub' }, `One row per skill the exam can ask for. A skill is mastered after ${STREAK_TO_MASTER} passes in a row on ${STREAK_TO_MASTER} different questions. Training then stops sending you that skill, apart from a short check after 3, 7 and 14 days so it does not fade.`),
    h('section', { class: 'grid3' },
      AREAS.map((a) => {
        const r = ready.areas[a.id];
        return h('div', { class: 'tile flat' }, h('h3', null, a.name), meter(r.level, `area-${a.id}`),
          h('p', { class: 'muted small' }, `${r.mastered} of ${r.total} skills mastered`));
      })));

  if (!store.isPersistent()) {
    main.append(h('p', { class: 'note warn' }, 'This browser is not letting the site save data (private window or blocked site data). Your scorecard will be lost when you close the tab; use Export below to keep it.'));
  }

  for (const a of AREAS) {
    const mine = rows.filter((r) => r.area === a.id).sort((x, y) => STATUS[x.status].order - STATUS[y.status].order || x.mastery - y.mastery);
    main.append(h('section', null,
      h('h2', null, a.name),
      h('div', { class: 'table-wrap' },
        h('table', { class: 'scorecard' },
          h('thead', null, h('tr', null, ['Skill', 'Status', 'Recent level', 'In a row', 'Attempts', 'Last practised', ''].map((c) => h('th', null, c)))),
          h('tbody', null, mine.map((r) => h('tr', null,
            h('th', { scope: 'row' }, r.name, h('span', { class: 'muted small block' }, r.what)),
            h('td', null, statusPill(r.status)),
            h('td', null, r.n ? [meter(r.mastery), h('span', { class: 'muted small' }, pct(r.mastery))] : h('span', { class: 'muted small' }, 'no data')),
            h('td', null, streakDots(r)),
            h('td', null, r.n ? `${r.correct} of ${r.n} passed` : '0'),
            h('td', null, ago(r.lastT)),
            h('td', null, link(`#/train/${r.id}`, 'Practise', 'btn small')))))))));
  }

  const file = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden' });
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const n = store.importText(await f.text());
      alert(`Imported ${n} attempts.`);
      render();
    } catch {
      alert('That file is not a scorecard export.');
    }
  });
  main.append(h('section', { class: 'data' },
    h('h2', null, 'Your data'),
    h('p', { class: 'muted' }, `${attempts.length} attempts are stored in this browser and nowhere else. There is no account and nothing is sent to a server, so nobody can see your scorecard, and it does not follow you to another device unless you move it yourself.`),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'button', onclick: () => {
        const url = URL.createObjectURL(new Blob([store.exportText()], { type: 'application/json' }));
        const a = h('a', { href: url, download: 'exam-coach-scorecard.json' });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } }, 'Export to a file'),
      h('button', { class: 'btn', type: 'button', onclick: () => file.click() }, 'Import from a file'),
      h('button', { class: 'btn danger', type: 'button', onclick: () => {
        if (confirm('Delete all attempts and start the scorecard from zero?')) { store.reset(); render(); }
      } }, 'Reset scorecard'), file)));
}

// ---------- question bank ----------

const bank = { area: '', skill: '', dataset: '', status: '' };

function lastAttempts() {
  const last = new Map();
  for (const a of store.attempts()) last.set(a.q, a);
  return last;
}

function viewBank() {
  const last = lastAttempts();
  const list = h('div', { class: 'qlist' });
  const count = h('p', { class: 'muted' });
  const select = (key, label, options) => {
    const el = h('select', { 'aria-label': label, onchange: (e) => { bank[key] = e.target.value; if (key === 'area') { bank.skill = ''; bank.dataset = ''; render(); } else draw(); } },
      h('option', { value: '' }, label), options.map(([v, t]) => h('option', { value: v }, t)));
    el.value = bank[key];
    return h('label', { class: 'filter' }, h('span', null, label), el);
  };
  const inArea = (x) => !bank.area || x.area === bank.area;
  const statusOf = (q) => { const a = last.get(q.id); return !a ? 'new' : a.score >= PASS ? 'passed' : 'missed'; };

  function draw() {
    const shown = QUESTIONS.filter((q) => (!bank.area || q.area === bank.area) && (!bank.skill || q.skills.includes(bank.skill))
      && (!bank.dataset || q.dataset === bank.dataset) && (!bank.status || statusOf(q) === bank.status));
    count.textContent = `${shown.length} of ${QUESTIONS.length} questions`;
    clear(list).append(...shown.map((q) => h('a', { class: 'qrow', href: `#/q/${q.id}` },
      h('span', { class: `dot ${statusOf(q)}`, title: { new: 'Not tried', passed: 'Passed last time', missed: 'Missed last time' }[statusOf(q)] }),
      h('span', { class: 'qrow-title' }, q.title),
      h('span', { class: `chip area-${q.area}` }, AREAS.find((a) => a.id === q.area).name),
      h('span', { class: 'chip' }, SKILL_BY_ID[q.skills[0]].name),
      h('span', { class: 'chip quiet' }, clock(q.seconds)))));
    if (!shown.length) list.append(h('p', { class: 'muted' }, 'No questions match these filters.'));
  }

  main.append(
    h('h1', null, 'Question bank'),
    h('p', { class: 'sub' }, 'Every question, with nothing hidden. Answering here counts on your scorecard too. If you would rather be sent to what you need, use Train.'),
    h('div', { class: 'filters' },
      select('area', 'All subjects', AREAS.map((a) => [a.id, a.name])),
      select('skill', 'All skills', SKILLS.filter(inArea).map((s) => [s.id, s.name])),
      select('dataset', 'All data files', Object.entries(DATASETS).filter(([, d]) => inArea(d)).map(([id, d]) => [id, d.name])),
      select('status', 'Any status', [['new', 'Not tried'], ['missed', 'Missed last time'], ['passed', 'Passed last time']])),
    count, list);
  draw();
}

function viewQuestion(id) {
  const q = QUESTION_BY_ID.get(id);
  if (!q) return viewMissing();
  const slot = h('div');
  const after = h('div', { class: 'after' });
  main.append(h('p', null, link('#/questions', 'Back to the question bank')), slot, after);
  const before = snapshot(q);
  mountQuestion(slot, q, {
    onDone(score) {
      store.addAttempt(q.id, score, 'bank');
      after.append(
        h('div', { class: 'note' }, h('p', { class: 'label' }, 'Scorecard update'), h('ul', null, scorecardNote(q, before))),
        h('div', { class: 'actions' }, link(`#/train/${q.skills[0]}`, `More on ${SKILL_BY_ID[q.skills[0]].name.toLowerCase()}`, 'btn primary'), link('#/questions', 'Back to the bank', 'btn')));
    },
  });
}

// ---------- exams ----------

function viewExams() {
  const taken = store.exams();
  const section = (kind, title, intro) => {
    const list = EXAMS.filter((e) => e.kind === kind);
    const untaken = list.filter((e) => !taken[e.id]);
    return h('section', null,
      h('div', { class: 'section-head' }, h('h2', null, title),
        h('button', { class: 'btn', type: 'button', onclick: () => { const from = untaken.length ? untaken : list; go(`#/exam/${from[Math.floor(Math.random() * from.length)].id}`); } }, 'Choose one for me')),
      h('p', { class: 'muted' }, intro),
      h('div', { class: 'qlist' }, list.map((e) => h('a', { class: 'qrow', href: `#/exam/${e.id}` },
        h('span', { class: `dot ${taken[e.id] ? (taken[e.id].score >= PASS ? 'passed' : 'missed') : 'new'}` }),
        h('span', { class: 'qrow-id' }, e.id),
        h('span', { class: 'qrow-title' }, e.title),
        h('span', { class: 'chip quiet' }, `${e.questionIds.length} questions`),
        h('span', { class: 'chip quiet' }, taken[e.id] ? `Last ${pct(taken[e.id].score)} · best ${pct(taken[e.id].best ?? taken[e.id].score)}` : 'Not taken')))));
  };
  main.append(
    h('h1', null, 'Practice exams'),
    h('p', { class: 'sub' }, 'The oral exam consists of a full data manipulation exam and a full data interpretation exam. These follow the same format and time limits. Results feed your scorecard.'),
    section('manipulation', 'Data manipulation', 'Eight minutes. Excel and SQL questions on two data files. Download and open both files before you start the timer.'),
    section('interpretation', 'Data interpretation', 'Five minutes for four questions on regression output from the restaurant case.'));
}

function viewExam(id) {
  const exam = EXAM_BY_ID.get(id);
  if (!exam) return viewMissing();
  const questions = exam.questionIds.map((qid) => QUESTION_BY_ID.get(qid));
  const stage = h('div');
  main.append(
    h('p', null, link('#/exams', 'Back to the exams')),
    h('h1', null, `${exam.id} · ${exam.kind === 'manipulation' ? 'Data manipulation exam' : 'Data interpretation exam'}`),
    h('p', { class: 'sub' }, `${exam.title}. ${questions.length} questions, ${Math.round(exam.seconds / 60)} minutes.`),
    stage);

  const intro = h('div', { class: 'note' },
    h('p', null, exam.kind === 'manipulation'
      ? 'Download and open both files before you press Start. In Excel, import tasks are part of the timed exam. For SQL you can run queries on this page or in your own SQLite tool. Explain each step out loud as you would to the examiner.'
      : 'Read the regression output and answer out loud or in key points. After you hand in you compare each answer with a model answer and a checklist.'),
    exam.datasets.map((d) => fileLinks(d)),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary big', type: 'button', onclick: start }, 'Start timer')));
  stage.append(intro);

  function start() {
    clear(stage);
    const parts = questions.map((q, i) => examQuestion(q, i + 1));
    const timerEl = h('span', { class: 'big-clock', role: 'timer' }, clock(exam.seconds));
    const handIn = h('button', { class: 'btn primary', type: 'button' }, 'Hand in');
    const bar = h('div', { class: 'exam-bar' }, h('span', null, 'Time remaining ', timerEl), handIn);
    const startT = Date.now();
    let finished = false;
    const stop = every(500, () => {
      const left = exam.seconds - (Date.now() - startT) / 1000;
      timerEl.textContent = clock(left);
      timerEl.classList.toggle('over', left <= 30);
      if (left <= 0) finish(true);
    });
    handIn.addEventListener('click', () => finish(false));
    stage.append(bar, ...parts.map((p) => p.node));

    async function finish(timeUp) {
      if (finished) return;
      finished = true;
      stop();
      const used = Math.min(exam.seconds, (Date.now() - startT) / 1000);
      clear(bar).append(h('span', null, timeUp ? 'Time is up. ' : `Handed in after ${clock(used)}. `, 'Review your answers below, then save the result.'));
      const reviews = [];
      for (const p of parts) reviews.push(await p.review());
      const needsTicks = reviews.some((r) => r.self);
      const save = h('button', { class: 'btn primary big', type: 'button' }, 'Save exam result');
      const result = h('div', { class: 'after' });
      stage.append(
        h('div', { class: 'note' }, needsTicks ? h('p', null, 'Tick the checklist points you covered in the explain questions before saving.') : null,
          h('div', { class: 'actions' }, save)), result);
      save.addEventListener('click', () => {
        save.disabled = true;
        stage.querySelectorAll('.checklist input').forEach((el) => { el.disabled = true; });
        const before = new Map(SKILLS.map((s) => [s.id, skillStats(s.id, store.attempts(), INDEX, Date.now())]));
        const scores = reviews.map((r) => r.score());
        questions.forEach((q, i) => store.addAttempt(q.id, scores[i], 'exam'));
        const total = scores.reduce((s, x) => s + x, 0) / scores.length;
        store.addExam(exam.id, total);
        const touched = [...new Set(questions.flatMap((q) => q.skills))];
        const now = Date.now();
        result.append(
          h('div', { class: 'note' },
            h('p', { class: 'score-line' }, 'Exam result: ', h('b', null, pct(total)), ` (${scores.filter((s) => s >= PASS).length} of ${scores.length} questions passed)`),
            h('p', { class: 'label' }, 'Scorecard update'),
            h('ul', null, touched.map((sid) => {
              const a = skillStats(sid, store.attempts(), INDEX, now);
              const b = before.get(sid);
              return h('li', null, h('b', null, SKILL_BY_ID[sid].name), ': ', b.status !== a.status ? [statusPill(b.status), ' to '] : null, statusPill(a.status));
            }))),
          h('div', { class: 'actions' }, link('#/train', 'Train my weak spots', 'btn primary big'), link('#/exams', 'Another exam', 'btn big')));
        result.scrollIntoView({ behavior: 'smooth' });
      });
      bar.scrollIntoView({ behavior: 'smooth' });
    }
  }
}

// ---------- about ----------

function viewAbout() {
  const counts = (t) => QUESTIONS.filter((q) => q.type === t).length;
  const p = (html) => h('p', { html });
  main.append(
    h('h1', null, 'How it works'),
    h('section', { class: 'prose' },
      h('h2', null, 'What is in the question bank'),
      p(`${QUESTIONS.length} questions, all based on the course cases and the skills practised in them: the PwC Excel assignment on NYC film permits, the four ETL cases, the IntegrateCo payroll case, the restaurant regression case, the Chinook and CS50 SQL assignments and the P-card audit case. ${counts('value')} ask for a value you compute in Excel, ${counts('sql')} ask for a SQL query, and ${counts('rubric')} ask you to explain something, as the oral exam does.`),
      h('h2', null, 'How answers are checked'),
      p('<b>Excel values.</b> Every expected value is computed by a script from the same data file you download; none is typed in by hand. The 20 answers PwC supplied with the film-permit assignment are reproduced by that script as a self-check. Numbers may be typed with a decimal point or a decimal comma.'),
      p('<b>SQL.</b> Your query and a reference query are both run in your browser on the same SQLite database, and the two result sets are compared. Any query that returns the right result is accepted, whichever way it is written. Row order only matters when the question asks for a sort.'),
      p('<b>Explain questions.</b> You write or say your answer first. Only then is the model answer shown, with a checklist of the points a complete answer makes. You tick the ones you covered, and 80% of the points counts as a pass.'),
      h('h2', null, 'How the scorecard decides'),
      p(`Each question trains one or two of ${SKILLS.length} skills. An attempt counts as a pass when it is right on the first try, or covers at least 80% of the checklist. A correct answer after a hint or a second try counts as half, and a revealed answer as a miss.`),
      p(`A skill is <b>mastered</b> after ${STREAK_TO_MASTER} passes in a row on ${STREAK_TO_MASTER} different questions, so repeating one familiar question cannot master it. Training then draws that skill about 30 times less often than one you are struggling with. After ${REVIEW_DAYS.join(', ')} days it comes back once as a check; a miss puts it back into training.`),
      p('Training picks the next skill at random, weighted towards skills that need work, are untested or are due for a check. Within the skill it prefers a question you have not seen, then one you missed. Every pick comes with the reason it was chosen.'),
      h('h2', null, 'The two reduced databases'),
      p('The course files <code>movies.db</code> (69 MB) and <code>pcards.db</code> (94 MB) are too large to load in a browser tab. The practice copies keep the same tables and columns but fewer rows: movies with at least 25,000 IMDb votes, and every transaction of one cardholder in ten. The numbers you get therefore differ from the full course files, but the queries are the same. Chinook and songs are unchanged.'),
      h('h2', null, 'Your data'),
      p('Your attempts are stored in this browser only. There is no account, no tracking and no server-side record, so a scorecard cannot be seen by the teacher or anyone else. You can export, import or delete it on the scorecard page.')));
}

function viewMissing() {
  main.append(h('h1', null, 'Page not found'), h('p', null, link('#/', 'Go to the start page')));
}

// ---------- router ----------

function render() {
  for (const id of timers) clearInterval(id);
  timers.clear();
  clear(main);
  const [, route = '', arg = ''] = location.hash.replace(/^#/, '').split('/').map(decodeURIComponent);
  document.querySelectorAll('header nav a').forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#/${['q'].includes(route) ? 'questions' : route === 'exam' ? 'exams' : route}`));
  ({ '': viewHome, train: () => viewTrain(arg), scorecard: viewScorecard, questions: viewBank, q: () => viewQuestion(arg),
    exams: viewExams, exam: () => viewExam(arg), about: viewAbout }[route] ?? viewMissing)();
  main.focus({ preventScroll: true });
}

window.addEventListener('hashchange', () => { render(); window.scrollTo({ top: 0 }); });
render();
