import test from 'node:test';
import assert from 'node:assert/strict';
import { numberReadings, checkValue, formatExpected, compareResults, isReadOnly } from '../public/js/check.js';

const ok = (input, expected, spec) => checkValue(input, expected, spec).ok;

test('numbers are read with either decimal mark and with thousands separators', () => {
  assert.deepEqual(numberReadings('266055.56'), [266055.56]);
  assert.deepEqual(numberReadings('266.055,56'), [266055.56]);
  assert.deepEqual(numberReadings('266,055.56'), [266055.56]);
  assert.deepEqual(numberReadings('1.086.734,19'), [1086734.19]);
  assert.deepEqual(numberReadings('$ 1,352,789.75'), [1352789.75]);
  assert.deepEqual(numberReadings('(398321.61)'), [-398321.61]);
  assert.deepEqual(numberReadings('7,84'), [7.84]);
  assert.deepEqual(numberReadings('33,502').sort(), [33.502, 33502]);
  assert.deepEqual(numberReadings('abc'), []);
  assert.deepEqual(numberReadings('12abc'), []);
});

test('integer answers must match exactly', () => {
  const spec = { kind: 'int' };
  assert.ok(ok('33502', 33502, spec));
  assert.ok(ok('33,502', 33502, spec));
  assert.ok(ok('33.502', 33502, spec));
  assert.ok(!ok('33503', 33502, spec));
  assert.ok(!ok('335', 33502, spec));
});

test('number answers use the tolerance of the question', () => {
  assert.ok(ok('3331.67', 3331.67, { kind: 'number', tol: 0.6 }));
  assert.ok(ok('3.331,7', 3331.67, { kind: 'number', tol: 0.6 }));
  assert.ok(!ok('3333', 3331.67, { kind: 'number', tol: 0.6 }));
  assert.ok(ok('-398321.61', -398321.61, { kind: 'number', tol: 0.01 }));
  assert.ok(!ok('398321.61', -398321.61, { kind: 'number', tol: 0.01 }), 'the sign matters');
});

test('percentages may be typed as a percentage or as a fraction', () => {
  const spec = { kind: 'percent', tol: 0.01 };
  assert.ok(ok('7.84', 7.84, spec));
  assert.ok(ok('7,84 %', 7.84, spec));
  assert.ok(ok('0.0784', 7.84, spec));
  assert.ok(!ok('78.4', 7.84, spec));
  assert.ok(!ok('0.0784%', 7.84, spec), 'a fraction with a percent sign is a different number');
});

test('text answers ignore case and spacing, and honour accepted alternatives', () => {
  assert.ok(ok('  shooting   permit ', 'Shooting Permit', { kind: 'text' }));
  assert.ok(ok('Torsdag', 'Thursday', { kind: 'text', accept: ['torsdag'] }));
  assert.ok(!ok('Friday', 'Thursday', { kind: 'text' }));
});

test('codes ignore leading zeros', () => {
  assert.ok(ok('9', '009', { kind: 'code' }));
  assert.ok(ok('009', '009', { kind: 'code' }));
  assert.ok(!ok('90', '009', { kind: 'code' }));
});

test('dates are accepted in the common written orders', () => {
  const spec = { kind: 'date' };
  for (const s of ['2011-12-07', '7/12/2011', '07-12-2011', '12/7/2011', '2011/12/7', '7.12.2011', '2011-12-07 16:38']) {
    assert.ok(ok(s, '2011-12-07', spec), s);
  }
  assert.ok(!ok('2011-12-08', '2011-12-07', spec));
  assert.ok(!ok('2012-12-07', '2011-12-07', spec));
});

test('empty and non-numeric input is reported, not graded', () => {
  assert.equal(checkValue('  ', 5, { kind: 'int' }).empty, true);
  assert.equal(checkValue('five', 5, { kind: 'int' }).invalid, true);
});

test('expected values are formatted for display', () => {
  assert.equal(formatExpected(2017, { kind: 'int' }), '2017');
  assert.equal(formatExpected(33502, { kind: 'int' }), '33,502');
  assert.equal(formatExpected(7.84, { kind: 'percent' }), '7.84%');
  assert.equal(formatExpected('009', { kind: 'code' }), '009');
});

const rs = (columns, rows) => ({ columns, rows });

test('result sets match regardless of row order unless the question is ordered', () => {
  const ref = rs(['n', 'c'], [['USA', 91], ['Canada', 56], ['France', 35]]);
  const shuffled = rs(['x', 'y'], [['France', 35], ['USA', 91], ['Canada', 56]]);
  assert.ok(compareResults(shuffled, ref).ok, 'column names are not compared');
  const ordered = compareResults(shuffled, ref, { ordered: true });
  assert.ok(!ordered.ok);
  assert.match(ordered.message, /wrong order/);
  assert.ok(compareResults(ref, ref, { ordered: true }).ok);
});

test('result set differences are explained', () => {
  const ref = rs(['n', 'c'], [['USA', 91], ['Canada', 56]]);
  assert.match(compareResults(rs(['n'], [['USA'], ['Canada']]), ref).message, /1 column; the question asks for 2/);
  assert.match(compareResults(rs(['n', 'c'], [['USA', 91]]), ref).message, /returns 1 row; the expected result has 2/);
  assert.match(compareResults(rs(['c', 'n'], [[91, 'USA'], [56, 'Canada']]), ref).message, /columns are in a different order/);
  assert.match(compareResults(rs(['n', 'c'], [['USA', 90], ['Canada', 56]]), ref).message, /values differ/);
});

test('numeric cells compare within tolerance; nulls only equal nulls', () => {
  const ref = rs(['v'], [[155335.5567]]);
  assert.ok(compareResults(rs(['v'], [[155335.56]]), ref).ok, 'rounded to cents');
  assert.ok(!compareResults(rs(['v'], [[155335.6]]), ref).ok);
  assert.ok(compareResults(rs(['v'], [[55.7]]), rs(['v'], [[55.62]]), { tol: 0.6 }).ok);
  assert.ok(compareResults(rs(['v'], [[null]]), rs(['v'], [[null]])).ok);
  assert.ok(!compareResults(rs(['v'], [[0]]), rs(['v'], [[null]])).ok);
  assert.ok(compareResults(rs(['v'], [['2009']]), rs(['v'], [[2009]])).ok, 'a year as text equals the same year as a number');
});

test('duplicate rows are counted, not collapsed', () => {
  const ref = rs(['v'], [['a'], ['a'], ['b']]);
  assert.ok(compareResults(rs(['v'], [['a'], ['b'], ['a']]), ref).ok);
  assert.ok(!compareResults(rs(['v'], [['a'], ['b'], ['b']]), ref).ok);
});

test('only single read-only statements are allowed', () => {
  assert.ok(isReadOnly('SELECT 1').ok);
  assert.equal(isReadOnly('  select * from t;  ').sql, 'select * from t');
  assert.ok(isReadOnly('WITH x AS (SELECT 1) SELECT * FROM x').ok);
  assert.ok(isReadOnly('-- note\nSELECT 1').ok);
  assert.ok(!isReadOnly('DROP TABLE pcards').ok);
  assert.ok(!isReadOnly('DELETE FROM Invoice').ok);
  assert.ok(!isReadOnly('SELECT 1; DROP TABLE t').ok);
  assert.ok(!isReadOnly('   ').ok);
});
