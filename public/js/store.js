// Progress lives in this browser only (localStorage). Nothing is sent to a server:
// there are no accounts, no analytics and no way for anyone else to see a scorecard.

const KEY = 'exam-coach.v1';
const empty = () => ({ version: 1, attempts: [], exams: {} });

let memory = null; // fallback when storage is unavailable (private window, blocked site data)
let persistent = true;

function read() {
  if (memory) return memory;
  try {
    const raw = localStorage.getItem(KEY);
    const data = raw ? JSON.parse(raw) : empty();
    return sanitise(data);
  } catch {
    persistent = false;
    memory = empty();
    return memory;
  }
}

function write(data) {
  if (!persistent) { memory = data; return; }
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    persistent = false;
    memory = data;
  }
}

function sanitise(data) {
  const out = empty();
  if (data && Array.isArray(data.attempts)) {
    out.attempts = data.attempts
      .filter((a) => a && typeof a.q === 'string' && Number.isFinite(a.t) && Number.isFinite(a.score))
      .map((a) => ({ q: a.q, t: a.t, score: Math.min(1, Math.max(0, a.score)), mode: typeof a.mode === 'string' ? a.mode : 'train' }))
      .sort((a, b) => a.t - b.t);
  }
  if (data && data.exams && typeof data.exams === 'object') {
    for (const [id, e] of Object.entries(data.exams)) {
      if (e && Number.isFinite(e.t) && Number.isFinite(e.score)) out.exams[id] = { t: e.t, score: e.score, runs: Number(e.runs) || 1, best: Number.isFinite(e.best) ? e.best : e.score };
    }
  }
  return out;
}

export const store = {
  isPersistent: () => { read(); return persistent; },
  attempts: () => read().attempts,
  exams: () => read().exams,
  addAttempt(q, score, mode, t = Date.now()) {
    const data = read();
    // keep timestamps strictly increasing so "most recent" is never ambiguous
    const last = data.attempts.length ? data.attempts[data.attempts.length - 1].t : 0;
    data.attempts.push({ q, t: Math.max(t, last + 1), score, mode });
    write(data);
  },
  addExam(id, score, t = Date.now()) {
    const data = read();
    const prev = data.exams[id];
    data.exams[id] = { t, score, runs: (prev?.runs ?? 0) + 1, best: Math.max(prev?.best ?? 0, score) };
    write(data);
  },
  reset() { memory = persistent ? null : empty(); write(empty()); },
  exportText() { return JSON.stringify(read(), null, 1); },
  importText(text) {
    const data = sanitise(JSON.parse(text));
    write(data);
    return data.attempts.length;
  },
};
