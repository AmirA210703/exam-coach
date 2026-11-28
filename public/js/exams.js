// Practice exams in the format of the oral exam:
//   Data manipulation   - 8 minutes, Excel and SQL questions on two data files
//   Data interpretation - 5 minutes, four questions on regression output
// Exams are generated from the question bank with a fixed seed, so "DM-07" is the
// same exam for everyone and every time.

import { DATASETS } from './skills.js';

export const MANIPULATION_SECONDS = 480;
export const INTERPRETATION_SECONDS = 300;

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(items, rng) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Take questions in the given order while they fit in the time budget. */
function fill(pool, budget, minCount) {
  const out = [];
  let used = 0;
  for (const q of pool) {
    if (used + q.seconds <= budget) { out.push(q); used += q.seconds; }
  }
  return out.length >= minCount ? { questions: out, seconds: used } : null;
}

const EXCEL_FILES = ['nyc', 'etl2', 'etl3', 'etl4', 'integrateco'];
const SQL_FILES = ['chinook', 'songs', 'movies', 'pcards'];

export function buildExams(questions) {
  const by = (ds) => questions.filter((q) => q.dataset === ds);
  const exams = [];
  const rng = mulberry32(20261128);

  // Data manipulation: half the time on one Excel file, half on one database.
  let n = 0;
  for (let round = 0; round < 2; round++) {
    for (const xl of EXCEL_FILES) {
      for (const db of SQL_FILES) {
        const a = fill(shuffled(by(xl), rng), 240, 2);
        const b = fill(shuffled(by(db), rng), MANIPULATION_SECONDS - (a ? a.seconds : 240), 2);
        if (!a || !b) continue;
        n += 1;
        exams.push({
          id: `DM-${String(n).padStart(2, '0')}`,
          kind: 'manipulation',
          title: `${DATASETS[xl].name} + ${DATASETS[db].name}`,
          seconds: MANIPULATION_SECONDS,
          datasets: [xl, db],
          questionIds: [...a.questions, ...b.questions].map((q) => q.id),
        });
      }
    }
  }

  // Data interpretation: four questions, as different in skill as the bank allows.
  const interp = questions.filter((q) => q.area === 'interp' && q.table);
  const tables = [...new Set(interp.map((q) => q.table))];
  let m = 0;
  for (let round = 0; round < 12; round++) {
    const order = shuffled(interp, rng);
    const anchor = tables[round % tables.length];
    const chosen = [];
    const skillsUsed = new Set();
    // start from one model, then add questions that bring a new skill
    for (const q of [...order.filter((x) => x.table === anchor), ...order.filter((x) => x.table !== anchor)]) {
      if (chosen.length === 4) break;
      if (skillsUsed.has(q.skills[0])) continue;
      chosen.push(q); skillsUsed.add(q.skills[0]);
    }
    for (const q of order) {
      if (chosen.length === 4) break;
      if (!chosen.includes(q)) chosen.push(q);
    }
    m += 1;
    exams.push({
      id: `DI-${String(m).padStart(2, '0')}`,
      kind: 'interpretation',
      title: 'Regression output: restaurant sales',
      seconds: INTERPRETATION_SECONDS,
      datasets: ['restaurant'],
      questionIds: chosen.map((q) => q.id),
    });
  }
  return exams;
}
