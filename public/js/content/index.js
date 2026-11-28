import { EXCEL_QUESTIONS } from './questions-excel.js';
import { SQL_QUESTIONS } from './questions-sql.js';
import { INTERP_QUESTIONS } from './questions-interp.js';
import { KEYS } from './keys.js';

import { EXTRA_HINTS } from './hints.js';

export { KEYS, EXTRA_HINTS };
// Hints written in the question files win; hints.js fills in the rest.
export const QUESTIONS = [...EXCEL_QUESTIONS, ...SQL_QUESTIONS, ...INTERP_QUESTIONS]
  .map((q) => (q.hints?.length ? q : { ...q, hints: EXTRA_HINTS[q.id] ?? [] }));
export const QUESTION_BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

/** The value a `value` question expects, looked up in the generated answer keys. */
export function expectedValue(question) {
  return KEYS[question.answer.key];
}
