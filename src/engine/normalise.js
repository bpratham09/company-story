// Step 2. Give every filing the same shape: one date format, one money unit (rupees), one kind.
// The original row is kept untouched in `raw`. Nothing is guessed here; anything unclear is noted.

import { parseFy, EARLIEST } from './years.js';

export const UNITS = {
  rupees: 1, rupee: 1, inr: 1, rs: 1,
  thousands: 1_000, thousand: 1_000,
  lakhs: 100_000, lakh: 100_000,
  crores: 10_000_000, crore: 10_000_000,
};

// Looks only at names listed here, so a form called “constructor” is just an unknown form.
const lookUp = (table, name) => (Object.prototype.hasOwnProperty.call(table, name) ? table[name] : null);

const KINDS = {
  incorporation: 'incorporation',
  accounts: 'accounts',
  'annual return': 'annual-return',
  'share allotment': 'shares',
  'loan registered': 'loan-taken',
  'loan repaid': 'loan-repaid',
  'director joined': 'director-joined',
  'director left': 'director-left',
};

export const toRupees = (value, unit) => Math.round(value * UNITS[unit]);

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Reads 2019-10-29 and 29/10/2019 (day first, as written in India). */
export function parseDate(value) {
  if (typeof value !== 'string') return { iso: null, style: 'missing' };
  const s = value.trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { iso: valid(+m[1], +m[2], +m[3]), style: 'iso' };
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (m) return { iso: valid(+m[3], +m[2], +m[1]), style: 'day-first' };
  return { iso: null, style: s ? 'unreadable' : 'missing' };
}

function valid(y, m, d) {
  if (y < EARLIEST) return null;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function normalise(rows) {
  const filings = [];
  const unreadable = [];
  rows.forEach((raw, position) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      unreadable.push({ position, raw });
      return;
    }
    const form = typeof raw.form === 'string' ? raw.form.trim() : '';
    const date = parseDate(raw.filed);
    const f = {
      key: position,
      position,
      raw,
      id: text(raw.id) ?? (isNum(raw.id) ? String(raw.id) : null),
      form: form || 'Form not named',
      kind: lookUp(KINDS, form.toLowerCase()) ?? 'other',
      date: date.iso,
      dateStyle: date.style,
      fy: parseFy(raw.financial_year),
      bad: [],
    };
    if (f.kind === 'accounts') readAccounts(f);
    if (f.kind === 'annual-return') f.shareholders = take(f, 'shareholders');
    if (f.kind === 'shares') { f.shares = take(f, 'shares'); f.amount = take(f, 'raised_inr'); }
    if (f.kind === 'loan-taken' || f.kind === 'loan-repaid') {
      f.amount = take(f, 'amount_inr');
      f.lender = text(raw.lender);
    }
    if (f.kind === 'incorporation') {
      f.amount = take(f, 'capital_inr');
      f.directors = Array.isArray(raw.directors) ? raw.directors.map(text).filter(Boolean) : [];
    }
    if (f.kind.startsWith('director-')) f.name = text(raw.name);
    filings.push(f);
  });
  return { filings, unreadable };
}

const text = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function take(f, field) {
  const v = f.raw[field];
  if (isNum(v)) return v;
  f.bad.push(field);
  return null;
}

function readAccounts(f) {
  const unit = text(f.raw.unit)?.toLowerCase() ?? null;
  f.unit = unit && lookUp(UNITS, unit) ? unit : null;
  if (!f.unit) f.bad.push('unit');
  const revenue = take(f, 'revenue');
  const profit = take(f, 'profit');
  f.revenue = f.unit && revenue != null ? toRupees(revenue, f.unit) : null;
  f.profit = f.unit && profit != null ? toRupees(profit, f.unit) : null;
  f.revised = /\b(revised|amended|restated|corrected)\b/i.test(text(f.raw.note) ?? '');
}
