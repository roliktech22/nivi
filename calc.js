// All budget calculations. No screen or storage code here, so it is easy to test.

export const CATEGORIES = ['Food', 'Travel', 'Shopping', 'Bills', 'Health', 'Other'];

const pad = (n) => String(n).padStart(2, '0');
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = (list) => round2(list.reduce((t, x) => t + x.amount, 0));

// Dates are kept as local 'YYYY-MM-DD' text, months as 'YYYY-MM'.
export const toDateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const monthOf = (dateKey) => dateKey.slice(0, 7);
export const dayOf = (dateKey) => Number(dateKey.slice(8, 10));

export function daysInMonth(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function addMonths(monthKey, n) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export const planFrom = (settings, startDay = 1) => ({
  salary: settings.salary,
  savingsPct: settings.savingsPct,
  fixed: settings.fixed.map((f) => ({ ...f })),
  startDay,
});

// Each month keeps its own copy of the plan, so changing the salary later
// does not change old months. Months when the app was not opened are filled in.
export function ensureMonths(state, today) {
  if (!(state.settings.salary > 0)) return false;
  const current = monthOf(today);
  const keys = Object.keys(state.months).sort();
  if (!keys.length) {
    state.months[current] = planFrom(state.settings, dayOf(today));
    return true;
  }
  let changed = false;
  for (let k = addMonths(keys[keys.length - 1], 1); k <= current; k = addMonths(k, 1)) {
    state.months[k] = planFrom(state.settings);
    changed = true;
  }
  return changed;
}

export function monthSummary(plan, allExpenses, monthKey, today) {
  const expenses = allExpenses.filter((e) => monthOf(e.date) === monthKey);
  const days = daysInMonth(monthKey);
  const isCurrent = monthOf(today) === monthKey;

  const savings = round2((plan.salary * plan.savingsPct) / 100);
  const fixed = sum(plan.fixed);
  const spendable = round2(plan.salary - savings - fixed);

  // First month: only count the days from when the app was started.
  const startDay = plan.startDay || 1;
  const beforeStart = spendable > 0 ? round2((spendable * (startDay - 1)) / days) : 0;
  const pool = round2(spendable - beforeStart);

  const spent = sum(expenses);
  const remaining = round2(pool - spent);

  const day = isCurrent ? dayOf(today) : days;
  const daysLeft = days - day + 1; // includes today
  const spentToday = sum(expenses.filter((e) => e.date === today));
  const dailyLimit = Math.max(0, Math.floor((pool - (spent - spentToday)) / daysLeft + 1e-6));

  return {
    days, daysLeft, isCurrent, startDay,
    salary: plan.salary, savings, fixed, spendable, beforeStart, pool,
    spent, remaining, spentToday, dailyLimit,
    todayLeft: round2(dailyLimit - spentToday),
    tomorrowLimit: daysLeft > 1 ? Math.max(0, Math.floor(remaining / (daysLeft - 1) + 1e-6)) : null,
    // Overspending eats into savings.
    savingsNow: round2(savings + Math.min(0, remaining)),
    // What is really saved when the month is over.
    savedAtEnd: round2(savings + remaining),
  };
}

export function categoryTotals(expenses) {
  return CATEGORIES
    .map((name) => ({ name, amount: sum(expenses.filter((e) => e.category === name)) }))
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}
