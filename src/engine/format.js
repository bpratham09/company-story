// Turning numbers and dates into words. Money is always held in whole rupees.

export const LAKH = 100_000;
export const CRORE = 10_000_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const trim = (n, digits) =>
  n.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** 112460000 → "₹11.25 crore" (or "₹11.25 Cr" when short). */
export function money(rupees, { short = false } = {}) {
  if (rupees == null) return 'not known';
  const sign = rupees < 0 ? '−' : '';
  let n = Math.abs(rupees);
  if (n < CRORE && n >= CRORE - 5000) n = CRORE; // would round to “100 lakh”
  if (n >= CRORE) return `${sign}₹${trim(n / CRORE, 2)}${short ? ' Cr' : ' crore'}`;
  if (n >= LAKH) return `${sign}₹${trim(n / LAKH, n < 10 * LAKH ? 2 : 1)}${short ? ' L' : ' lakh'}`;
  return `${sign}₹${trim(n, 0)}`;
}

/** A number exactly as it was typed, with Indian commas. */
export const plain = (n) => {
  if (typeof n !== 'number') return String(n);
  return (n < 0 ? '−' : '') + trim(Math.abs(n), 6);
};

/** "2019-10-29" → "29 Oct 2019" */
export function day(iso) {
  if (!iso) return 'date not known';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export const monthYear = (iso) => {
  const [y, m] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};

export const count = (n, one, many = one + 's') => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

export function list(items) {
  const a = items.filter(Boolean);
  if (a.length < 2) return a[0] ?? '';
  return `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
}

/** Percentage change in words; null when the comparison would mislead. */
export function change(from, to) {
  if (from == null || to == null || from <= 0) return null;
  return (to - from) / from;
}

export const percent = (r) => `${trim(Math.abs(r) * 100, Math.abs(r) < 0.1 ? 1 : 0)}%`;
