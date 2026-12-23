import {
  CATEGORIES, addMonths, categoryTotals, ensureMonths, monthOf, monthSummary, planFrom, round2, sum, toDateKey,
} from './calc.js';
import { MAX_AMOUNT, makeBackup, newId, parseBackup, update } from './db.js';

const $ = (id) => document.getElementById(id);
const today = () => toDateKey(new Date());
const BACKUP_EVERY_DAYS = 14;

let state;
let tab = 'home';
let historyMonth = null;

// ---------- small helpers ----------

// Builds an element. Text is always added as text, never as HTML.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k in node) node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}

// Simple line icons, drawn on a 24 x 24 grid.
const ICONS = {
  Food: 'M4 11h16a8 8 0 0 1-5 7.4V20H9v-1.6A8 8 0 0 1 4 11zM9 7.5c-1-1.5 1-2 0-3.5M14 7.5c-1-1.5 1-2 0-3.5',
  Travel: 'M5 16V7a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM5 11h14M8 17v3M16 17v3M8.5 14h.01M15.5 14h.01',
  Shopping: 'M6 8h12l1 12H5L6 8zM9 8V7a3 3 0 0 1 6 0v1',
  Bills: 'M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6',
  Health: 'M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z',
  Other: 'M12 4l2.300 5.200L20 12l-5.700 2.800L12 20l-2.300-5.200L4 12l5.700-2.800L12 4z',
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1v-8z',
  history: 'M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  theme: 'M12 4a8 8 0 1 0 0 16c1.300 0 2-.9 2-1.900 0-1.300-1-1.600-1-2.700 0-.9.7-1.400 1.600-1.400H17a3 3 0 0 0 3-3c0-4-3.600-7-8-7zM8 11h.01M11 8h.01M15 8.500h.01M8 15h.01',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
};
function svg(tag, attrs, ...children) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
const icon = (name) => svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));
const badge = (category) => el('span', { className: 'badge', 'data-cat': category }, icon(category));

// ---------- animation ----------

const canAnimate = () => !document.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.22, 1, .36, 1)';
let lastRing = 0; // the ring and number move from the last value to the new one
let lastAmount = 0;
let newExpenseId = null;

// Counts up or down to the new amount. The final text is always set.
function countTo(node, from, to) {
  const finish = () => { node.textContent = money(to); };
  finish();
  if (from === to || !canAnimate()) return;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / 600);
    if (t === 1 || !node.isConnected) return finish();
    node.textContent = money(Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    return requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  setTimeout(finish, 900);
}

let doneTimer;
function celebrate() {
  navigator.vibrate?.(12);
  $('add').textContent = '✓';
  $('add').classList.add('done');
  clearTimeout(doneTimer);
  doneTimer = setTimeout(() => {
    $('add').textContent = '+';
    $('add').classList.remove('done');
  }, 1000);
}

// The ring shows how much of today's limit is still left.
function ring(left, limit, ...inside) {
  const part = limit > 0 ? Math.min(1, Math.max(0, left / limit)) : 0;
  const circle = { cx: 60, cy: 60, r: 54, pathLength: 100 };
  const drawing = svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' }, svg('circle', { ...circle, class: 'ring-track' }));
  if (part > 0) {
    const arc = svg('circle', { ...circle, class: 'ring-left', 'stroke-dasharray': `${part * 100} 100` });
    drawing.append(arc);
    if (part !== lastRing && canAnimate()) {
      arc.animate([{ strokeDasharray: `${lastRing * 100} 100` }, { strokeDasharray: `${part * 100} 100` }], { duration: 700, easing: EASE });
    }
  }
  lastRing = part;
  return el('div', { className: 'ring' }, drawing, el('div', {}, ...inside));
}

const money = (n) => (n < 0 ? '−' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', {
  minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2,
});
const asDate = (key) => new Date(`${key}T12:00:00`);
const monthName = (key) => asDate(`${key}-01`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
const dayName = (key) => (key === today() ? 'Today'
  : asDate(key).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }));

function bar(part, whole) {
  const fill = el('i');
  fill.style.width = `${whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0}%`;
  return el('div', { className: 'track' }, fill);
}

let toastTimer;
function toast(message, undo) {
  $('toast').replaceChildren(el('span', {}, message));
  if (undo) {
    $('toast').append(el('button', { type: 'button', onclick: () => { hideToast(); undo(); } }, 'Undo'));
  }
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 6000 : 3000);
}
const hideToast = () => $('toast').classList.remove('show');

async function save(change) {
  try {
    state = await update((s) => { ensureMonths(s, today()); return change(s); });
    render();
    return true;
  } catch (err) {
    console.error(err);
    toast('Could not save. Please try again.');
    return false;
  }
}

function readAmount(input) {
  const n = round2(Number(input.value));
  return input.value !== '' && n > 0 && n <= MAX_AMOUNT ? n : null;
}

// ---------- expenses ----------

async function addExpense({ amount, category, note, date = today() }) {
  const expense = { id: newId(), date, amount, category, note };
  newExpenseId = expense.id;
  if (await save((s) => { s.expenses.push(expense); })) {
    celebrate();
    toast(`Added ${money(amount)}`, () => removeExpense(expense.id));
    return true;
  }
  return false;
}

const removeExpense = (id) => save((s) => { s.expenses = s.expenses.filter((e) => e.id !== id); });

let editingId = null;
function openExpense(expense) {
  const form = $('expense-form');
  form.reset();
  editingId = expense?.id ?? null;
  $('expense-title').textContent = expense ? 'Edit expense' : 'Add expense';
  $('expense-delete').hidden = !expense;
  const f = form.elements;
  f.amount.value = expense?.amount ?? '';
  f.category.value = expense?.category ?? CATEGORIES[0];
  f.note.value = expense?.note ?? '';
  const firstMonth = Object.keys(state.months).sort()[0];
  f.date.min = `${firstMonth}-${String(state.months[firstMonth].startDay).padStart(2, '0')}`;
  f.date.max = today();
  f.date.value = expense?.date ?? today();
  $('expense-dialog').showModal();
  if (!expense) f.amount.focus();
}

$('category-options').append(...CATEGORIES.map((c) => el('label', {},
  el('input', { type: 'radio', name: 'category', value: c }), el('span', { 'data-cat': c }, icon(c), c))));

let saving = false;
$('expense-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target.elements;
  const amount = readAmount(f.amount);
  if (saving || amount === null) return;
  saving = true;
  const data = { amount, category: f.category.value, note: f.note.value.trim(), date: f.date.value };
  const ok = editingId
    ? await save((s) => { Object.assign(s.expenses.find((e) => e.id === editingId) ?? {}, data); })
    : await addExpense(data);
  saving = false;
  if (ok) {
    if (editingId) toast('Saved');
    $('expense-dialog').close();
  }
});
$('expense-cancel').addEventListener('click', () => $('expense-dialog').close());
$('expense-delete').addEventListener('click', async () => {
  const old = state.expenses.find((e) => e.id === editingId);
  $('expense-dialog').close();
  if (old && await removeExpense(old.id)) {
    toast('Expense deleted', () => save((s) => { s.expenses.push(old); }));
  }
});
$('add').addEventListener('click', () => openExpense());

const expenseRow = (e) => el('li', { className: e.id === newExpenseId ? 'new' : '' }, el('button', { type: 'button', className: 'row', onclick: () => openExpense(e) },
  badge(e.category),
  el('span', { className: 'grow' }, e.note || e.category, e.note ? el('small', {}, e.category) : null),
  el('b', {}, money(e.amount))));

const line = (label, value, cls = '') => el('li', { className: `row ${cls}` }, el('span', {}, label), el('span', {}, value));

// ---------- Home ----------

function backupReminder() {
  if (state.expenses.length < 10) return null;
  const days = state.lastBackup ? (asDate(today()) - asDate(state.lastBackup)) / 86400000 : Infinity;
  if (days < BACKUP_EVERY_DAYS) return null;
  return el('div', { className: 'card' },
    el('p', {}, 'Your data is only on this phone. Save a backup now.'),
    el('button', { type: 'button', className: 'primary', onclick: downloadBackup }, 'Download backup'));
}

function startStep(number, done, title, help, onclick) {
  const body = [
    el('span', { className: `step ${done ? 'done' : ''}` }, done ? '✓' : String(number)),
    el('span', { className: 'grow' }, title, el('small', {}, help)),
  ];
  return el('li', {}, onclick && !done
    ? el('button', { type: 'button', className: 'row', onclick }, ...body, el('span', { ariaHidden: 'true' }, '›'))
    : el('div', { className: 'row' }, ...body));
}

const startGuide = (started) => el('div', { className: 'card' },
  el('h2', {}, 'Start in 3 steps'),
  el('ul', { className: 'rows' },
    startStep(1, started, 'Set your salary', 'And how much you want to save'),
    startStep(2, started && state.settings.fixed.length > 0, 'Add fixed costs', 'Rent, bills, EMI. Skip if you have none', started && (() => show('settings'))),
    startStep(3, false, 'Add your first expense', 'Tap + each time you spend', started && (() => openExpense()))));

function lastSevenDays() {
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = asDate(today());
    d.setDate(d.getDate() - 6 + i);
    const key = toDateKey(d);
    return { key, d, amount: sum(state.expenses.filter((e) => e.date === key)) };
  });
  const most = Math.max(...days.map((x) => x.amount));
  if (!most) return null;
  return el('div', { className: 'card' },
    el('h2', {}, 'Last 7 days'),
    el('ol', { className: 'week' }, days.map(({ key, d, amount }) => {
      const fill = el('i');
      fill.style.height = `${amount ? Math.max(6, (amount / most) * 100) : 0}%`;
      return el('li', { className: key === today() ? 'today' : '' },
        el('small', {}, amount ? `₹${Math.round(amount).toLocaleString('en-IN', { notation: amount >= 10000 ? 'compact' : 'standard' })}` : '–'),
        el('div', {}, fill),
        el('span', {}, d.toLocaleDateString('en-IN', { weekday: 'short' })));
    })));
}

function renderHome() {
  const month = monthOf(today());
  const plan = state.months[month];
  if (!plan) {
    return [el('h1', {}, 'Welcome to Nivi'), el('div', { className: 'card' },
      el('p', {}, 'Enter your monthly salary to see how much you can spend each day.'),
      el('button', { type: 'button', className: 'primary wide', onclick: () => show('settings') }, 'Set my salary')), startGuide(false)];
  }
  const s = monthSummary(plan, state.expenses, month, today());
  const over = s.todayLeft < 0 || s.remaining < 0;
  const list = state.expenses.filter((e) => e.date === today()).reverse();
  const last = state.expenses[state.expenses.length - 1];

  let tip = 'You are on track today.';
  if (s.pool <= 0) tip = 'Your savings and fixed costs use all of your salary. Lower one of them in Settings.';
  else if (s.savingsNow < 0) tip = `You have used all of this month's savings and ${money(-s.savingsNow)} more.`;
  else if (s.remaining < 0) tip = `This month's budget is finished. You have used ${money(-s.remaining)} of your savings.`;
  else if (s.todayLeft < 0 && s.tomorrowLimit !== null) tip = `Tomorrow's limit will be ${money(s.tomorrowLimit)}.`;
  else if (s.todayLeft < 0) tip = null;
  else if (s.spentToday === 0) tip = 'Nothing spent yet today.';
  else if (s.todayLeft < s.dailyLimit / 4) tip = 'Careful, you are close to today’s limit.';

  const left = Math.abs(s.todayLeft);
  const amount = el('div', { className: `amount ${money(left).length > 6 ? 'long' : ''}` });
  countTo(amount, lastAmount, left);
  lastAmount = left;

  return [
    el('header', {}, el('p', { className: 'muted' }, asDate(today()).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })),
      el('h1', {}, monthName(month))),
    el('div', { className: `card hero ${over ? 'over' : ''}` },
      ring(s.todayLeft, s.dailyLimit,
        el('div', {}, s.todayLeft < 0 ? 'Over today’s limit by' : 'You can spend today'),
        amount),
      el('p', {}, `Limit ${money(s.dailyLimit)} · Spent ${money(s.spentToday)}`),
      tip && el('p', {}, tip)),
    !state.expenses.length && startGuide(true),
    el('div', { className: 'tiles' },
      ...[
        ['Left this month', money(s.remaining), s.remaining < 0],
        ['Days left', String(s.daysLeft)],
        ['Spent this month', money(s.spent)],
        ['Savings', money(s.savingsNow), s.savingsNow < s.savings],
      ].map(([label, value, bad]) => el('div', { className: 'card' },
        el('span', { className: 'muted' }, label), el('b', { className: bad ? 'bad' : '' }, value)))),
    backupReminder(),
    (state.settings.quick.length > 0 || last) && el('div', { className: 'card' },
      el('h2', {}, 'Quick add'),
      el('div', { className: 'chips' },
        ...state.settings.quick.map((q) => el('button', {
          type: 'button', onclick: () => addExpense({ amount: q.amount, category: q.category, note: q.name }),
          'data-cat': q.category,
        }, icon(q.category), `${q.name} ${money(q.amount)}`)),
        last && el('button', {
          type: 'button', onclick: () => addExpense({ amount: last.amount, category: last.category, note: last.note }),
          className: 'plain',
        }, `Repeat last: ${last.note || last.category} ${money(last.amount)}`))),
    el('div', { className: 'card' },
      el('h2', {}, 'Today'),
      list.length ? el('ul', { className: 'rows' }, list.map(expenseRow))
        : el('p', { className: 'muted' }, 'No expenses yet today. Tap + to add one.')),
    lastSevenDays(),
  ];
}

// ---------- History ----------

function renderHistory() {
  const keys = Object.keys(state.months).sort();
  if (!keys.length) return [el('h1', {}, 'History'), el('p', { className: 'muted' }, 'Set your salary first.')];
  if (!state.months[historyMonth]) historyMonth = keys[keys.length - 1];

  const month = historyMonth;
  const s = monthSummary(state.months[month], state.expenses, month, today());
  const expenses = state.expenses.filter((e) => monthOf(e.date) === month);
  const byDay = [...new Set(expenses.map((e) => e.date))].sort().reverse();
  const go = (n) => { historyMonth = addMonths(month, n); render(); };

  return [
    el('div', { className: 'month' },
      el('button', { type: 'button', className: 'tinted', ariaLabel: 'Previous month', disabled: month === keys[0], onclick: () => go(-1) }, '‹'),
      el('h1', {}, monthName(month)),
      el('button', { type: 'button', className: 'tinted', ariaLabel: 'Next month', disabled: month === keys[keys.length - 1], onclick: () => go(1) }, '›')),
    el('div', { className: 'card' },
      el('ul', { className: 'rows' },
        line('Salary', money(s.salary)),
        line('Savings goal', money(-s.savings)),
        line('Fixed costs', money(-s.fixed)),
        s.beforeStart > 0 && line(`Days before you started (1–${s.startDay - 1})`, money(-s.beforeStart)),
        line('Daily expenses', money(-s.spent)),
        line(s.isCurrent ? 'Left to spend' : 'Left at month end', money(s.remaining), `total ${s.remaining < 0 ? 'bad' : ''}`),
        !s.isCurrent && line('Total saved', money(s.savedAtEnd), `total ${s.savedAtEnd < 0 ? 'bad' : ''}`))),
    expenses.length > 0 && el('div', { className: 'card' },
      el('h2', {}, 'By category'),
      categoryTotals(expenses).map((c) => el('div', { className: 'cat', 'data-cat': c.name },
        badge(c.name),
        el('div', { className: 'cat-line' }, el('span', {}, c.name),
          el('span', {}, `${money(c.amount)} · ${Math.round((c.amount / s.spent) * 100)}%`)),
        bar(c.amount, s.spent)))),
    el('div', { className: 'card' },
      el('h2', {}, 'All expenses'),
      expenses.length ? byDay.map((d) => {
        const items = expenses.filter((e) => e.date === d).reverse();
        return [el('p', { className: 'day' }, `${dayName(d)} · ${money(sum(items))}`),
          el('ul', { className: 'rows' }, items.map(expenseRow))];
      }).flat() : el('p', { className: 'muted' }, 'No expenses in this month.')),
  ];
}

// ---------- Settings ----------

// Saves a settings change and applies it to the current month, not to old months.
const saveSettings = (change) => save((s) => {
  change(s.settings);
  const current = s.months[monthOf(today())];
  if (current) s.months[monthOf(today())] = planFrom(s.settings, current.startDay);
  else ensureMonths(s, today());
});

function numberSetting(label, key, max, step) {
  return el('label', {}, label, el('input', {
    id: `set-${key}`, type: 'number', inputMode: 'decimal', min: 0, max, step,
    value: state.settings[key] || (key === 'savingsPct' ? 0 : ''),
    onchange: async (ev) => {
      const n = round2(Number(ev.target.value));
      const ok = ev.target.value !== '' && n >= 0 && n <= max && (key !== 'salary' || n > 0);
      if (!ok) {
        ev.target.value = state.settings[key] || '';
        toast(key === 'salary' ? 'Enter a salary above 0.' : 'Enter a number from 0 to 100.');
      } else if (await saveSettings((s) => { s[key] = n; })) toast('Saved');
    },
  }));
}

function listSetting({ key, title, help, withCategory, placeholder }) {
  const items = state.settings[key];
  return el('div', { className: 'card' },
    el('h2', {}, title), el('p', { className: 'muted' }, help),
    el('ul', { className: 'rows' }, items.map((item) => el('li', { className: 'row' },
      el('span', {}, `${item.name} · ${money(item.amount)}`, withCategory ? el('small', {}, item.category) : null),
      el('button', {
        type: 'button', className: 'tinted', ariaLabel: `Remove ${item.name}`,
        onclick: async () => {
          if (await saveSettings((s) => { s[key] = s[key].filter((x) => x.id !== item.id); })) {
            toast(`Removed ${item.name}`, () => saveSettings((s) => { s[key].push(item); }));
          }
        },
      }, 'Remove')))),
    el('form', {
      onsubmit: async (ev) => {
        ev.preventDefault();
        const f = ev.target.elements;
        const amount = readAmount(f.amount);
        const name = f.itemName.value.trim();
        if (amount === null || !name) return;
        const item = { id: newId(), name, amount };
        if (withCategory) item.category = f.category.value;
        if (await saveSettings((s) => { s[key].push(item); })) toast(`Added ${name}`);
      },
    },
    el('div', { className: 'pair' },
      el('label', {}, 'Name', el('input', { name: 'itemName', type: 'text', maxLength: 40, required: true, placeholder, autocomplete: 'off' })),
      el('label', {}, 'Amount (₹)', el('input', { name: 'amount', type: 'number', inputMode: 'decimal', min: 0.01, max: MAX_AMOUNT, step: 0.01, required: true, autocomplete: 'off' }))),
    withCategory && el('label', {}, 'Category', el('select', { name: 'category' }, CATEGORIES.map((c) => el('option', {}, c)))),
    el('button', { type: 'submit', className: 'primary' }, 'Add')));
}

function renderSettings() {
  const { salary, savingsPct, fixed } = state.settings;
  const savings = round2((salary * savingsPct) / 100);
  const left = round2(salary - savings - sum(fixed));
  return [
    el('h1', {}, 'Settings'),
    el('div', { className: 'card' },
      numberSetting('Monthly salary (₹)', 'salary', MAX_AMOUNT, 0.01),
      numberSetting('Savings (% of salary)', 'savingsPct', 100, 0.01),
      salary > 0 && el('ul', { className: 'rows' },
        line('Savings each month', money(savings)),
        line('Fixed costs', money(sum(fixed))),
        line('For daily expenses', money(left), `total ${left <= 0 ? 'bad' : ''}`)),
      el('p', { className: 'muted' }, 'Changes apply from this month. Old months stay the same.')),
    listSetting({
      key: 'fixed', title: 'Fixed monthly costs', placeholder: 'Rent',
      help: 'Rent, recharge, EMI. These are counted every month, so do not add them again as expenses.',
    }),
    listSetting({
      key: 'quick', title: 'Quick add buttons', placeholder: 'Lunch', withCategory: true,
      help: 'One tap on Home adds these to today.',
    }),
    el('div', { className: 'card' },
      el('h2', {}, 'Backup'),
      el('p', { className: 'muted' }, `Your data is only on this phone. Last backup: ${state.lastBackup ? dayName(state.lastBackup) : 'never'}.`),
      el('div', { className: 'actions' },
        el('button', { type: 'button', className: 'primary', onclick: downloadBackup }, 'Download backup'),
        el('button', { type: 'button', className: 'tinted', onclick: () => fileInput.click() }, 'Restore'))),
  ];
}

// ---------- backup ----------

async function downloadBackup() {
  const name = `nivi-backup-${today()}.json`;
  const file = new File([makeBackup({ ...state, lastBackup: today() })], name, { type: 'application/json' });
  // iPhone Home Screen apps save files best through the share sheet.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err.name !== 'AbortError') toast('Could not save the backup.');
      return;
    }
  } else {
    const url = URL.createObjectURL(file);
    const a = el('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  await save((s) => { s.lastBackup = today(); });
}

const fileInput = el('input', { type: 'file', accept: '.json,application/json', hidden: true });
document.body.append(fileInput);
fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  let data;
  try {
    data = parseBackup(await file.text());
  } catch (err) {
    toast(err.message);
    return;
  }
  if (!confirm(`Restore ${data.expenses.length} expenses from this backup? This replaces all data now in the app.`)) return;
  if (await save(() => { ensureMonths(data, today()); return data; })) {
    historyMonth = null;
    toast('Backup restored');
  }
});

// ---------- theme menu (header button) ----------

function themeOptions() {
  const { THEMES, get, set } = globalThis.budgetTheme;
  const now = get();
  const dot = (color) => { const d = el('i', { className: 'dot' }); if (color) d.style.background = color; return d; };
  const radio = (name, value, checked, onchange) => el('input', { type: 'radio', name, value, checked, onchange });

  const customDot = dot(now.theme === 'custom' ? now.custom : '');
  const custom = el('label', { className: `swatch ${now.theme === 'custom' ? 'on' : ''}` },
    el('input', {
      type: 'color', value: now.custom, ariaLabel: 'Choose your own colour',
      oninput: (ev) => {
        set({ theme: 'custom', custom: ev.target.value });
        customDot.style.background = ev.target.value;
        custom.classList.add('on');
        document.querySelectorAll('input[name=theme]').forEach((r) => { r.checked = false; });
      },
    }), customDot, 'Custom');

  return [
    el('div', { className: 'chips modes' }, [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([value, label]) => el('label', {},
      radio('mode', value, now.mode === value, () => set({ mode: value })), el('span', {}, label)))),
    el('div', { className: 'swatches' },
      Object.entries(THEMES).map(([value, t]) => el('label', { className: 'swatch' },
        radio('theme', value, now.theme === value, () => {
          set({ theme: value });
          custom.classList.remove('on');
        }), dot(t.color), t.name)),
      custom),
  ];
}

$('theme-button').append(icon('theme'));
$('theme-button').addEventListener('click', () => {
  $('theme-options').replaceChildren(...themeOptions());
  $('theme-dialog').showModal();
});
// A tap outside the menu closes it.
$('theme-dialog').addEventListener('click', (ev) => { if (ev.target === ev.currentTarget) ev.currentTarget.close(); });

// ---------- screens ----------

const screens = { home: renderHome, history: renderHistory, settings: renderSettings };
let shownDay = null;

function render() {
  shownDay = today();
  for (const name of Object.keys(screens)) {
    $(name).hidden = name !== tab;
    $(name).replaceChildren(...(name === tab ? screens[name]().flat().filter(Boolean) : []));
  }
  document.querySelectorAll('nav button').forEach((b) => {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  newExpenseId = null;
  $('add').classList.toggle('hint', !state.expenses.some((e) => e.date === today()));
  $('add').hidden = tab === 'settings' || !state.months[monthOf(today())];
}

function show(name) {
  tab = name;
  if (name === 'history') historyMonth = null;
  render();
  // Play the screen's entrance only when the screen changes, not on every save.
  $(name).classList.remove('enter');
  void $(name).offsetWidth;
  $(name).classList.add('enter');
  scrollTo(0, 0);
}
document.querySelectorAll('nav button').forEach((b) => {
  b.prepend(icon(b.dataset.tab));
  b.addEventListener('click', () => show(b.dataset.tab));
});

// A new day or month can start while the app stays open.
function checkNewDay() {
  if (state && !document.hidden && today() !== shownDay && !$('expense-dialog').open) save(() => {});
}
document.addEventListener('visibilitychange', checkNewDay);
setInterval(checkNewDay, 30000);

if (await save(() => {})) {
  navigator.storage?.persist?.().catch(() => {});
} else {
  $('home').hidden = false;
  $('home').append(el('div', { className: 'card' },
    'The app could not open its storage. Turn off private browsing and reload.'));
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
