// Indian financial years run 1 April to 31 March. A year is held as its start: 2019 means 2019-20.

/** Company registration in India began in 1850, so an older year is a typing mistake. */
export const EARLIEST = 1850;

export const fyLabel = (start) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;

/** "2019-20", "2019-2020", "FY 2019-20" → 2019. Anything else → null. */
export function parseFy(text) {
  if (typeof text !== 'string') return null;
  const m = text.trim().match(/^(?:FY\s*)?(\d{4})\s*[-–/]\s*(\d{2}|\d{4})$/i);
  if (!m) return null;
  const start = Number(m[1]);
  const end = m[2].length === 2 ? Number(m[2]) : Number(m[2]) % 100;
  return start >= EARLIEST && end === (start + 1) % 100 ? start : null;
}

/** The financial year a calendar date falls in. */
export function fyOfDate(iso) {
  const [y, m] = iso.split('-').map(Number);
  return m >= 4 ? y : y - 1;
}

// Usual last dates when the annual meeting is held by 30 September:
// accounts within 30 days of it, annual return within 60.
// For 2019-20 the registrars gave every company three more months for the meeting.
const LONGER = { 2019: { accounts: '2021-01-30', annualReturn: '2021-03-01' } };

/** The last day of a financial year. */
export const fyEnd = (fy) => `${fy + 1}-03-31`;

export const usualDue = (fy) => ({ accounts: `${fy + 1}-10-30`, annualReturn: `${fy + 1}-11-29` });
export const extendedDue = (fy) => LONGER[fy] ?? null;
