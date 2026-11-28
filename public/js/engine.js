// The scorecard engine: turns a history of attempts into a mastery estimate per skill
// and picks the next question so that practice goes where it is needed.
//
// Pure functions only (no DOM, no storage) so the same code runs in the browser
// and in the tests.
//
// An attempt is { q: questionId, t: timestampMs, score: 0..1 }.
//   1    = right on the first try, or every point of the checklist covered
//   0.5  = right after a wrong try or after opening a hint
//   0    = answer revealed, or still wrong when the student gave up

export const PASS = 0.8;            // an attempt at or above this counts as "got it"
export const STREAK_TO_MASTER = 5;  // passes in a row, on different questions, to master a skill
export const REVIEW_DAYS = [3, 7, 14]; // a mastered skill comes back for one check after these intervals
const DAY = 86400000;
const RECENT = 6;                   // attempts that feed the mastery estimate
const DECAY = 0.7;                  // weight of each older attempt relative to the next newer one

export const STATUS = {
  new: { label: 'Not tried', order: 1 },
  learning: { label: 'Needs work', order: 0 },
  building: { label: 'Getting there', order: 2 },
  review: { label: 'Due for a check', order: 3 },
  mastered: { label: 'Mastered', order: 4 },
};

// How strongly each status pulls the next question. Mastered skills are almost never
// drawn: that is the point of the scorecard. They return through 'review' instead.
export const PULL = { learning: 1.0, review: 0.9, new: 0.8, building: 0.6, mastered: 0.03 };

export function indexQuestions(questions) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const bySkill = new Map();
  for (const q of questions) {
    for (const s of q.skills) {
      if (!bySkill.has(s)) bySkill.set(s, []);
      bySkill.get(s).push(q);
    }
  }
  return { byId, bySkill };
}

/** Attempts that trained a skill, oldest first. */
export function attemptsForSkill(skillId, attempts, index) {
  return attempts.filter((a) => index.byId.get(a.q)?.skills.includes(skillId));
}

export function skillStats(skillId, attempts, index, now) {
  const mine = attemptsForSkill(skillId, attempts, index);
  const pool = index.bySkill.get(skillId)?.length ?? 0;
  const need = Math.max(1, Math.min(STREAK_TO_MASTER, pool));
  const base = { skill: skillId, n: mine.length, pool, need, mastery: 0, streak: 0, lastT: null, correct: 0 };
  if (mine.length === 0) return { ...base, status: 'new', dueIn: null };

  // Mastery estimate: recency-weighted average of the latest attempts.
  let wSum = 0, sSum = 0;
  mine.slice(-RECENT).reverse().forEach((a, i) => {
    const w = DECAY ** i;
    wSum += w; sSum += w * a.score;
  });
  const mastery = sSum / wSum;

  // Current run of passes, counting each question once so that repeating one
  // familiar question cannot master a skill.
  const run = [];
  for (let i = mine.length - 1; i >= 0 && mine[i].score >= PASS; i--) run.push(mine[i]);
  const streak = new Set(run.map((a) => a.q)).size;
  const lastT = mine[mine.length - 1].t;
  const correct = mine.filter((a) => a.score >= PASS).length;
  const out = { ...base, mastery, streak, lastT, correct };

  if (streak >= need) {
    // Spaced review: each extra pass after mastering lengthens the interval before the next check.
    const extra = Math.max(0, run.length - need);
    const interval = REVIEW_DAYS[Math.min(extra, REVIEW_DAYS.length - 1)] * DAY;
    const dueIn = lastT + interval - now;
    return { ...out, status: dueIn <= 0 ? 'review' : 'mastered', dueIn };
  }
  return { ...out, status: mastery < 0.5 ? 'learning' : 'building', dueIn: null };
}

export function scorecard(skills, attempts, index, now) {
  return skills.map((s) => ({ ...s, ...skillStats(s.id, attempts, index, now) }));
}

/** Share of skills mastered and average mastery, overall and per area. */
export function readiness(card) {
  const summarise = (rows) => {
    const done = rows.filter((r) => r.status === 'mastered' || r.status === 'review').length;
    const avg = rows.reduce((s, r) => s + (r.status === 'mastered' || r.status === 'review' ? 1 : r.mastery), 0) / (rows.length || 1);
    return { total: rows.length, mastered: done, level: avg };
  };
  const areas = {};
  for (const r of card) (areas[r.area] ??= []).push(r);
  return { all: summarise(card), areas: Object.fromEntries(Object.entries(areas).map(([k, v]) => [k, summarise(v)])) };
}

function weightedPick(items, weightOf, rng) {
  const total = items.reduce((s, x) => s + weightOf(x), 0);
  if (total <= 0) return items[Math.floor(rng() * items.length)];
  let roll = rng() * total;
  for (const x of items) {
    roll -= weightOf(x);
    if (roll <= 0) return x;
  }
  return items[items.length - 1];
}

/**
 * Choose the next practice question.
 * opts: { areas?: string[], skillIds?: string[] (restrict), rng?: () => number, avoid?: string[] (question ids just shown) }
 * Returns { question, skill, reason } or null when the filter leaves nothing.
 */
export function pickNext(skills, attempts, index, now, opts = {}) {
  const rng = opts.rng ?? Math.random;
  const avoid = new Set(opts.avoid ?? []);
  const eligible = skills.filter((s) => (!opts.areas || opts.areas.includes(s.area))
    && (!opts.skillIds || opts.skillIds.includes(s.id))
    && (index.bySkill.get(s.id)?.length ?? 0) > 0);
  if (eligible.length === 0) return null;
  const card = scorecard(eligible, attempts, index, now);

  // 1. Pick the skill. Within a status, lower mastery pulls harder.
  const skill = weightedPick(card, (r) => PULL[r.status] * (r.status === 'learning' || r.status === 'building' ? 1.3 - r.mastery : 1), rng);

  // 2. Pick the question for that skill: unseen first, then ones last answered wrong,
  //    then the one seen longest ago. Prefer questions whose main skill this is.
  const last = new Map();
  for (const a of attempts) last.set(a.q, a);
  const pool = index.bySkill.get(skill.id);
  const candidates = pool.filter((q) => !avoid.has(q.id));
  const from = candidates.length ? candidates : pool;
  const rank = (q) => {
    const a = last.get(q.id);
    const main = q.skills[0] === skill.id ? 0.5 : 0;
    if (!a) return 3 + main;
    if (a.score < PASS) return 2 + main;
    return 1 + main + Math.min(0.9, (now - a.t) / (30 * DAY)) * 0.4; // stays below 2
  };
  let best = -Infinity, top = [];
  for (const q of from) {
    const r = rank(q);
    if (r > best + 1e-9) { best = r; top = [q]; } else if (Math.abs(r - best) <= 1e-9) top.push(q);
  }
  const question = top[Math.floor(rng() * top.length)];
  return { question, skill, reason: explain(skill, last.get(question.id)) };
}

function explain(skill, lastAttempt) {
  const name = skill.name;
  const tally = skill.n ? `${skill.correct} of ${skill.n} attempts right so far` : '';
  let why;
  if (skill.status === 'new') why = `You have not practised "${name}" yet, so the scorecard cannot tell whether you need it.`;
  else if (skill.status === 'learning') why = `"${name}" is one of your weakest skills (${tally}).`;
  else if (skill.status === 'building') why = `"${name}" is improving but not mastered: ${skill.streak} of the ${skill.need} passes in a row you need (${tally}).`;
  else if (skill.status === 'review') why = `You mastered "${name}" a while ago. One quick check keeps it from fading before the exam.`;
  else why = `You have mastered "${name}"; this is an occasional maintenance question.`;
  if (lastAttempt && lastAttempt.score < PASS) why += ' You missed this question last time.';
  return why;
}
