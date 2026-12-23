// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { monthSummary, ensureMonths, categoryTotals, addMonths, daysInMonth } from '../calc.js';
import { emptyState, makeBackup, parseBackup } from '../db.js';

const plan = { salary: 20000, savingsPct: 20, fixed: [{ amount: 6000 }], startDay: 1 };
const exp = (date, amount, category = 'Food') => ({ id: date + amount, date, amount, category, note: '' });

test('20,000 salary gives 333 per day in a 30-day month', () => {
  const s = monthSummary(plan, [], '2026-11', '2026-11-01');
  assert.equal(s.savings, 4000);
  assert.equal(s.pool, 10000);
  assert.equal(s.dailyLimit, 333);
});

test('limit updates: 4,000 spent in 10 days leaves 300 per day', () => {
  const s = monthSummary(plan, [exp('2026-11-05', 4000)], '2026-11', '2026-11-11');
  assert.equal(s.daysLeft, 20);
  assert.equal(s.dailyLimit, 300);
});

test("today's spending lowers what is left today, not today's limit", () => {
  const s = monthSummary(plan, [exp('2026-11-01', 200)], '2026-11', '2026-11-01');
  assert.equal(s.dailyLimit, 333);
  assert.equal(s.todayLeft, 133);
});

test('overspending gives limit 0 and reduces savings', () => {
  const s = monthSummary(plan, [exp('2026-11-02', 11000)], '2026-11', '2026-11-10');
  assert.equal(s.dailyLimit, 0);
  assert.equal(s.remaining, -1000);
  assert.equal(s.savingsNow, 3000);
});

test('last day of the month', () => {
  const s = monthSummary(plan, [exp('2026-11-02', 9000)], '2026-11', '2026-11-30');
  assert.equal(s.dailyLimit, 1000);
  assert.equal(s.tomorrowLimit, null);
});

test('starting mid-month only budgets the remaining days', () => {
  const p = { ...plan, startDay: 16 };
  assert.equal(monthSummary(p, [], '2026-11', '2026-11-16').pool, 5000);
  assert.equal(monthSummary(p, [], '2026-11', '2026-11-16').dailyLimit, 333);
});

test('fixed costs above salary do not give a positive limit', () => {
  const s = monthSummary({ ...plan, fixed: [{ amount: 18000 }] }, [], '2026-11', '2026-11-01');
  assert.equal(s.dailyLimit, 0);
  assert.equal(s.savingsNow, 2000);
});

test('new months are created, gaps filled, old months unchanged', () => {
  const st = emptyState();
  assert.equal(ensureMonths(st, '2026-11-10'), false);
  st.settings.salary = 20000;
  ensureMonths(st, '2026-11-10');
  assert.equal(st.months['2026-11'].startDay, 10);
  st.settings.salary = 25000;
  ensureMonths(st, '2027-01-03');
  assert.deepEqual(Object.keys(st.months), ['2026-11', '2026-12', '2027-01']);
  assert.equal(st.months['2026-11'].salary, 20000);
  assert.equal(st.months['2027-01'].salary, 25000);
  assert.equal(st.months['2027-01'].startDay, 1);
});

test('dates: year change and leap year', () => {
  assert.equal(addMonths('2026-12', 1), '2027-01');
  assert.equal(addMonths('2027-01', -1), '2026-12');
  assert.equal(daysInMonth('2028-02'), 29);
});

test('category totals add paise correctly', () => {
  const t = categoryTotals([exp('2026-11-01', 0.1), exp('2026-11-01', 0.2), exp('2026-11-01', 5, 'Travel')]);
  assert.deepEqual(t, [{ name: 'Travel', amount: 5 }, { name: 'Food', amount: 0.3 }]);
});

test('backup round trip keeps the data; bad files are refused', () => {
  const st = emptyState();
  st.settings.salary = 20000;
  ensureMonths(st, '2026-11-10');
  st.expenses.push(exp('2026-11-10', 55.5));
  const back = parseBackup(makeBackup(st));
  assert.equal(back.expenses[0].amount, 55.5);
  assert.deepEqual(back.months, st.months);
  for (const bad of ['', 'null', '{}', '{"app":"my-budget"}']) assert.throws(() => parseBackup(bad), /valid Nivi/);
  st.expenses[0].date = '2026-11-31';
  assert.throws(() => parseBackup(makeBackup(st)), /valid Nivi/);
});
