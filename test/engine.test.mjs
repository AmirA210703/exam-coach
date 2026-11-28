import test from 'node:test';
import assert from 'node:assert/strict';
import { indexQuestions, skillStats, scorecard, readiness, pickNext, PULL } from '../public/js/engine.js';

const DAY = 86400000;
const NOW = 1_800_000_000_000;
const SKILLS = [
  { id: 'a', area: 'x', name: 'Skill A' },
  { id: 'b', area: 'x', name: 'Skill B' },
  { id: 'c', area: 'y', name: 'Skill C' },
];
const QUESTIONS = [
  ...[1, 2, 3, 4, 5].map((i) => ({ id: `a${i}`, skills: ['a'] })),
  ...[1, 2, 3, 4, 5].map((i) => ({ id: `b${i}`, skills: ['b'] })),
  ...[1, 2, 3, 4, 5].map((i) => ({ id: `c${i}`, skills: ['c'] })),
];
const INDEX = indexQuestions(QUESTIONS);
const att = (q, score, minutesAgo) => ({ q, score, t: NOW - minutesAgo * 60000 });
const seeded = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

test('a skill with no attempts is new', () => {
  const s = skillStats('a', [], INDEX, NOW);
  assert.equal(s.status, 'new');
  assert.equal(s.n, 0);
});

test('five passes in a row on different questions master a skill', () => {
  const four = [att('a1', 1, 50), att('a2', 1, 40), att('a3', 1, 30), att('a4', 1, 20)];
  assert.equal(skillStats('a', four, INDEX, NOW).status, 'building');
  const five = [...four, att('a5', 1, 10)];
  const s = skillStats('a', five, INDEX, NOW);
  assert.equal(s.status, 'mastered');
  assert.equal(s.streak, 5);
  assert.equal(s.need, 5);
});

test('repeating the same question does not master a skill', () => {
  const same = [50, 40, 30, 20, 10, 5].map((m) => att('a1', 1, m));
  const s = skillStats('a', same, INDEX, NOW);
  assert.equal(s.streak, 1);
  assert.notEqual(s.status, 'mastered');
});

test('a half-credit answer breaks the streak', () => {
  const s = skillStats('a', [att('a1', 1, 40), att('a2', 1, 30), att('a3', 0.5, 20), att('a4', 1, 10)], INDEX, NOW);
  assert.equal(s.streak, 1);
  assert.equal(s.status, 'building');
});

test('repeated misses mark a skill as needing work', () => {
  const s = skillStats('a', [att('a1', 0, 30), att('a2', 0, 20), att('a3', 1, 10)], INDEX, NOW);
  assert.equal(s.status, 'learning');
  assert.ok(s.mastery < 0.5);
});

test('a mastered skill falls due for review after three days, and a pass extends the interval', () => {
  const base = [1, 2, 3, 4, 5].map((i) => att(`a${i}`, 1, 60 - i * 10));
  assert.equal(skillStats('a', base, INDEX, NOW + 2 * DAY).status, 'mastered');
  assert.equal(skillStats('a', base, INDEX, NOW + 4 * DAY).status, 'review');
  const checked = [...base, { q: 'a1', score: 1, t: NOW + 4 * DAY }];
  assert.equal(skillStats('a', checked, INDEX, NOW + 9 * DAY).status, 'mastered', 'second interval is 7 days');
  assert.equal(skillStats('a', checked, INDEX, NOW + 12 * DAY).status, 'review');
});

test('missing a review check returns the skill to training', () => {
  const s = skillStats('a', [...[1, 2, 3, 4, 5].map((i) => att(`a${i}`, 1, 70 - i * 10)), att('a1', 0, 10)], INDEX, NOW);
  assert.equal(s.streak, 0);
  assert.ok(['learning', 'building'].includes(s.status));
});

test('attempts on other skills do not affect a skill', () => {
  const s = skillStats('a', [att('b1', 0, 30), att('c1', 0, 20)], INDEX, NOW);
  assert.equal(s.status, 'new');
});

test('readiness counts mastered skills per area', () => {
  const attempts = [1, 2, 3, 4, 5].map((i) => att(`a${i}`, 1, 60 - i * 10));
  const r = readiness(scorecard(SKILLS, attempts, INDEX, NOW));
  assert.equal(r.all.mastered, 1);
  assert.equal(r.areas.x.mastered, 1);
  assert.equal(r.areas.y.mastered, 0);
});

test('training almost never draws a mastered skill while another needs work', () => {
  const attempts = [
    ...[1, 2, 3, 4, 5].map((i) => att(`a${i}`, 1, 200 - i * 10)), // a mastered
    att('b1', 0, 100), att('b2', 0, 90),                          // b weak
    ...[1, 2, 3, 4, 5].map((i) => att(`c${i}`, 1, 80 - i * 10)),  // c mastered
  ];
  const rng = seeded(7);
  const counts = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 2000; i++) counts[pickNext(SKILLS, attempts, INDEX, NOW, { rng }).skill.id] += 1;
  assert.ok(counts.b / 2000 > 0.9, `weak skill drawn ${counts.b} of 2000 times`);
  assert.ok(counts.a + counts.c > 0, 'mastered skills are still drawn occasionally');
  assert.ok(PULL.mastered < PULL.building);
});

test('within a skill, unseen questions come before missed ones, and missed before passed', () => {
  const rng = seeded(3);
  const only = { skillIds: ['a'], rng };
  let attempts = [att('a1', 1, 50), att('a2', 0, 40)];
  for (let i = 0; i < 20; i++) assert.ok(['a3', 'a4', 'a5'].includes(pickNext(SKILLS, attempts, INDEX, NOW, only).question.id));
  attempts = [att('a1', 1, 50), att('a2', 0, 40), att('a3', 1, 30), att('a4', 1, 20), att('a5', 1, 10)];
  for (let i = 0; i < 20; i++) assert.equal(pickNext(SKILLS, attempts, INDEX, NOW, only).question.id, 'a2');
});

test('the picker respects area and avoid filters and explains its choice', () => {
  const rng = seeded(11);
  for (let i = 0; i < 50; i++) {
    const p = pickNext(SKILLS, [], INDEX, NOW, { areas: ['y'], avoid: ['c1', 'c2'], rng });
    assert.equal(p.skill.id, 'c');
    assert.ok(!['c1', 'c2'].includes(p.question.id));
    assert.match(p.reason, /Skill C/);
  }
  assert.equal(pickNext(SKILLS, [], INDEX, NOW, { areas: ['nope'], rng }), null);
});
