// Runs on Node's own test runner: npm test. The expected values below were worked out by hand from the file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildReport } from '../src/engine/index.js';
import { parseDate } from '../src/engine/normalise.js';
import { parseFy, fyOfDate } from '../src/engine/years.js';
import { money } from '../src/engine/format.js';

const read = (p) => readFileSync(new URL(`../data/${p}`, import.meta.url), 'utf8');
const original = JSON.parse(read('filings.json'));
const report = buildReport(read('filings.json'));
const year = (fy) => report.years.find((y) => y.fy === fy);
const found = (type, r = report) => r.findings.find((f) => f.type === type);
const withFilings = (filings) => buildReport(JSON.stringify({ company: 'Test Private Limited', filings }));
const acc = (id, fy, unit, revenue, profit = 1, extra = {}) => ({ id, form: 'Accounts', filed: `${+fy.slice(0, 4) + 1}-10-20`, financial_year: fy, unit, revenue, profit, ...extra });

test('every year has the right revenue and profit, in rupees', () => {
  const expected = {
    2016: [1840000, -310000], 2017: [9640000, 410000], 2018: [21470000, 1820000],
    2019: [19830000, -2260000], 2020: [null, null], 2021: [41290000, 2980000],
    2022: [63800000, 5400000], 2023: [89100000, 7700000], 2024: [112460000, 10230000],
  };
  for (const [fy, [rev, pro]] of Object.entries(expected)) {
    assert.equal(year(+fy).revenue, rev, `revenue ${fy}`);
    assert.equal(year(+fy).profit, pro, `profit ${fy}`);
  }
  assert.equal(report.years.length, 9);
});

test('finds all eleven things, and nothing else', () => {
  assert.deepEqual(report.findings.map((f) => f.type).sort(), [
    'date-format', 'duplicate', 'late-allowed', 'loan-order', 'missing-accounts', 'missing-returns',
    'mixed-units', 'order', 'revised', 'short-year', 'wrong-unit',
  ]);
});

test('each finding points at the right filing', () => {
  const ids = (t) => found(t).filings.map((f) => f.id);
  assert.deepEqual(ids('wrong-unit'), ['S1239']);
  assert.deepEqual(ids('duplicate'), ['S1081']);
  assert.deepEqual(ids('revised'), ['S1166', 'S1171']);
  assert.deepEqual(ids('loan-order'), ['S1190', 'S1102']);
  assert.deepEqual(ids('mixed-units'), ['S1014', 'S1204']);
  assert.deepEqual(ids('late-allowed'), ['S1129']);
  assert.deepEqual(found('missing-accounts').years, [2020]);
});

test('the impossible repayment date is not placed in any year, and its window comes from its neighbours', () => {
  assert.equal(report.undated.length, 1);
  assert.deepEqual(report.undated[0].window, { before: 'S1171', after: 'S1204', from: '2022-12-15', to: '2023-10-29' });
  assert.ok(!report.years.some((y) => y.events.some((e) => /Repaid/.test(e.text))));
});

test('a return that was not yet due is not called missing', () => {
  assert.match(found('missing-returns').title, /^5 /);
  assert.match(found('missing-returns').did, /did not count 2024-25/);
});

test('growth is never measured from the short first year, or called yearly across the gap', () => {
  assert.equal(year(2017).change, null);
  assert.match(year(2021).line, /2\.1 times 2019-20, the last year on file/);
});

test('the board follows people joining and leaving', () => {
  assert.deepEqual(report.board, ['Meera Joshi', 'Farah Khan']);
});

test('the original rows are never changed', () => {
  assert.deepEqual(report.filings.map((f) => f.raw), original.filings);
});

test('the order of the list does not change the story', () => {
  const back = withFilings([...original.filings].reverse());
  assert.deepEqual(back.years.map((y) => [y.fy, y.revenue, y.profit]), report.years.map((y) => [y.fy, y.revenue, y.profit]));
});

test('the unit check works on other companies, and leaves real growth alone', () => {
  const wrong = withFilings([acc('A1', '2018-19', 'crores', 2.1, 0.1), acc('A2', '2019-20', 'crores', 250, 9), acc('A3', '2020-21', 'crores', 3, 0.1)]);
  assert.equal(wrong.years[1].revenue, 25000000);
  const real = withFilings([acc('A1', '2018-19', 'lakhs', 10), acc('A2', '2019-20', 'lakhs', 90), acc('A3', '2020-21', 'lakhs', 700)]);
  assert.equal(found('wrong-unit', real), undefined);
  assert.equal(found('odd-figure', real), undefined);
});

test('two different accounts with no “Revised” note are left for a person to check', () => {
  const r = withFilings([acc('A1', '2018-19', 'lakhs', 10), { ...acc('A2', '2018-19', 'lakhs', 12), filed: '2019-12-01' }]);
  assert.equal(found('revised', r).group, 'verify');
  assert.equal(r.years[0].revenue, 1200000);
});

test('dates and years', () => {
  assert.equal(parseDate('29/10/2019').iso, '2019-10-29');
  assert.equal(parseDate('31/02/2019').iso, null);
  assert.equal(parseDate(null).iso, null);
  assert.equal(parseFy('1999-00'), 1999);
  assert.equal(parseFy('2019-21'), null);
  assert.equal(fyOfDate('2020-03-31'), 2019);
  assert.equal(fyOfDate('2020-04-01'), 2020);
});

test('money in words', () => {
  assert.equal(money(112460000), '₹11.25 crore');
  assert.equal(money(-2260000), '−₹22.6 lakh');
  assert.equal(money(50000), '₹50,000');
});

test('empty, broken and wrong files get a clear message, not a crash', () => {
  const codes = { '': 'empty-file', '   ': 'empty-file', '{"a":': 'not-json', '{}': 'no-list', 'null': 'no-list', '5': 'no-list', '[]': 'no-filings', '{"filings":[1,"x",null]}': 'not-filings' };
  for (const [text, code] of Object.entries(codes)) assert.equal(buildReport(text).code, code, text);
  assert.equal(buildReport(read('samples/empty.json')).code, 'no-filings');
  assert.match(buildReport(read('samples/broken.json')).detail, /line 7/);
});

test('a messy file still gives a story and says what it could not read', () => {
  const r = buildReport(read('samples/messy.json'));
  assert.ok(r.ok);
  for (const t of ['unreadable', 'bad-date', 'bad-field', 'before-start', 'reused-id', 'profit-over-revenue']) assert.ok(found(t, r), t);
  assert.equal(r.years.find((y) => y.fy === 2019).revenue, null, 'a figure with no unit is not guessed');
});

test('over a thousand filings in under a second', () => {
  const t = performance.now();
  const r = buildReport(read('samples/long.json'));
  assert.equal(r.years.length, 45);
  assert.ok(performance.now() - t < 1000);
});

/* ---------- found while trying to break the page ---------- */

const plus = (...extra) => withFilings([...original.filings, ...extra]);
const headline = report.headline;

test('names that JavaScript already uses are treated as plain text', () => {
  for (const word of ['constructor', '__proto__', 'toString']) {
    assert.ok(withFilings([{ id: word, form: word, filed: '2020-01-01' }, { id: word, form: 'X', filed: '2020-01-02' }]).ok, word);
    const r = withFilings([acc(word, '2019-20', word, 5)]);
    assert.equal(r.years[0].revenue, null);
    assert.ok(!JSON.stringify([r.headline, r.short]).includes('NaN'));
  }
});

test('one mistyped year does not stretch or change the story', () => {
  const future = buildReport(JSON.stringify({ filings: [...original.filings, { id: 'S9001', form: 'Director joined', filed: '2091-01-01', name: 'Z' }] }), { today: '2026-12-28' });
  assert.equal(future.years.length, 9);
  assert.ok(found('future-date', future));
  const old = plus(acc('S9002', '1920-21', 'lakhs', 5));
  assert.equal(old.years.length, 9);
  assert.equal(old.headline, headline);
  assert.ok(found('bad-year', old));
});

test('accounts filed before their year ended are left out and flagged', () => {
  const r = plus(acc('S9003', '2025-26', 'lakhs', 1300, 100, { filed: '2025-10-31' }));
  assert.equal(r.headline, headline);
  assert.ok(found('bad-year', r));
});

test('an odd last year is flagged but not changed', () => {
  const r = withFilings(original.filings.map((f) => (f.id === 'S1266' ? { ...f, unit: 'rupees' } : f)));
  assert.equal(r.years.at(-1).revenue, 1125);
  assert.deepEqual(found('odd-figure', r).years, [2024]);
});

test('just under a crore is not written as 100 lakh', () => assert.equal(money(9999999), '₹1 crore'));

test('thousands of damaged files never crash the engine or leak code words into the text', () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const junk = [null, '', 0, -1, 1e300, {}, [], 'constructor', 'x'.repeat(300), true, '2019-13-45', '99/99/9999', '2020-21', -5.5, ['a']];
  const fields = ['id', 'form', 'filed', 'financial_year', 'unit', 'revenue', 'profit', 'directors', 'lender', 'amount_inr', 'name', 'shares', 'raised_inr', 'note', 'shareholders', 'capital_inr'];
  for (let i = 0; i < 3000; i++) {
    const filings = structuredClone(original.filings);
    for (let j = 0; j < 1 + rnd() * 8; j++) pick(filings)[pick(fields)] = pick(junk);
    const r = withFilings(filings);
    const words = JSON.stringify([r.headline, r.short, r.years.map((y) => [y.title, y.line, y.events.map((e) => e.text)]), r.findings.map((f) => [f.title, f.found, f.did, f.was, f.now])]);
    assert.doesNotMatch(words, /undefined|NaN|Infinity|\[object/);
  }
});

test('“since then” is only said when it is true', () => {
  const later = withFilings([acc('A1', '2018-19', 'lakhs', 50, -9), acc('A2', '2019-20', 'lakhs', 60, 2), acc('A3', '2020-21', 'lakhs', 70, -1), acc('A4', '2021-22', 'lakhs', 80, 3)]);
  assert.doesNotMatch(later.short.join(' '), /since then/);
  assert.match(later.short.join(' '), /latest loss was in 2020-21/);
  assert.match(report.short.join(' '), /since then shows a profit/);
  const worst = report.years.findIndex((y) => y.fy === 2019);
  assert.ok(report.years.slice(worst + 1).every((y) => y.profit == null || y.profit > 0));
});
