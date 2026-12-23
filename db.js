// Saves everything on this phone, in the browser's IndexedDB.
import { CATEGORIES, daysInMonth, round2 } from './calc.js';

const DB_NAME = 'my-budget';
const STORE = 'data';
const KEY = 'state';
export const MAX_AMOUNT = 10000000;

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const emptyState = () => ({
  version: 1,
  settings: {
    salary: 0,
    savingsPct: 20,
    fixed: [],
    quick: [
      { id: 'q1', name: 'Chai', amount: 20, category: 'Food' },
      { id: 'q2', name: 'Auto', amount: 50, category: 'Travel' },
    ],
  },
  months: {},
  expenses: [],
  lastBackup: null,
});

let dbPromise;
function open() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => { dbPromise = undefined; throw err; });
  return dbPromise;
}

// Reads the saved data, lets `change` edit it, and saves it in one transaction.
// Resolves only after the data is really stored.
export async function update(change) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    let state;
    const req = store.get(KEY);
    req.onsuccess = () => {
      try {
        state = req.result ?? emptyState();
        state = change(state) ?? state;
        store.put(state, KEY);
      } catch (err) {
        tx.abort();
        reject(err);
      }
    };
    tx.oncomplete = () => resolve(state);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Checks a backup file and returns clean data. Throws if it is not a valid backup.
export function parseBackup(text) {
  const fail = () => { throw new Error('This is not a valid Nivi backup file.'); };
  let raw;
  try { raw = JSON.parse(text); } catch { fail(); }
  if (raw?.app !== 'my-budget' || raw.data?.version !== 1) fail();
  const d = raw.data;

  const text40 = (v) => (typeof v === 'string' ? v.slice(0, 40) : '');
  const amount = (v) => (Number.isFinite(v) && v > 0 && v <= MAX_AMOUNT ? round2(v) : fail());
  const salary = (v) => (Number.isFinite(v) && v >= 0 && v <= MAX_AMOUNT ? round2(v) : fail());
  const pct = (v) => (Number.isFinite(v) && v >= 0 && v <= 100 ? v : fail());
  const category = (v) => (CATEGORIES.includes(v) ? v : 'Other');
  const list = (v) => (Array.isArray(v) ? v : fail());
  const month = (v) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : fail());
  const date = (v) => {
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) fail();
    const day = Number(v.slice(8));
    return day >= 1 && day <= daysInMonth(month(v.slice(0, 7))) ? v : fail();
  };
  const fixed = (v) => list(v).map((f) => ({ id: newId(), name: text40(f?.name), amount: amount(f?.amount) }));

  const months = {};
  for (const [k, p] of Object.entries(d.months ?? fail())) {
    months[month(k)] = {
      salary: salary(p?.salary),
      savingsPct: pct(p?.savingsPct),
      fixed: fixed(p?.fixed),
      startDay: Number.isInteger(p?.startDay) && p.startDay >= 1 && p.startDay <= daysInMonth(k) ? p.startDay : 1,
    };
  }
  const expenses = list(d.expenses).map((e) => ({
    id: newId(), date: date(e?.date), amount: amount(e?.amount),
    category: category(e?.category), note: text40(e?.note),
  }));
  if (expenses.some((e) => !months[e.date.slice(0, 7)])) fail();

  return {
    version: 1,
    settings: {
      salary: salary(d.settings?.salary),
      savingsPct: pct(d.settings?.savingsPct),
      fixed: fixed(d.settings?.fixed),
      quick: list(d.settings?.quick).map((q) => ({
        id: newId(), name: text40(q?.name), amount: amount(q?.amount), category: category(q?.category),
      })),
    },
    months,
    expenses,
    lastBackup: typeof d.lastBackup === 'string' ? date(d.lastBackup) : null,
  };
}

export const makeBackup = (state) => JSON.stringify({ app: 'my-budget', data: state }, null, 2);
