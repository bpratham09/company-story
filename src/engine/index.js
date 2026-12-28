// The whole engine in one call. No page code in here, so it can run in tests, on a server or in a browser.
//   text → parse → normalise → clean → tell → report

import { parse } from './parse.js';
import { normalise } from './normalise.js';
import { clean } from './clean.js';
import { tell } from './story.js';

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function buildReport(text, { today = localToday() } = {}) {
  const parsed = parse(text);
  if (!parsed.ok) return parsed;
  const ctx = clean(normalise(parsed.filings), today);
  return {
    ok: true,
    note: parsed.note,
    ...tell(ctx, parsed.company),
    findings: ctx.findings,
    filings: ctx.all,
    unreadable: ctx.unreadable,
  };
}
