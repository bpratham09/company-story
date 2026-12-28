// Writes the engine's results as tab-separated text for the C++ animation, so both use the same numbers.
import { readFileSync, writeFileSync } from 'node:fs';
import { buildReport } from '../src/engine/index.js';
import { money, plain } from '../src/engine/format.js';

const r = buildReport(readFileSync(new URL('../data/filings.json', import.meta.url), 'utf8'));
const lines = [['company', r.company], ['headline', r.headline]];
for (const y of r.years) {
  const raw = (y.filing?.replaces?.[0] ?? y.filing)?.raw;
  lines.push(['year', y.label, y.reading, raw?.revenue ?? 0, raw ? plain(raw.revenue) : '-', y.revenue ?? 0, y.profit ?? 0, y.filing?.unitFix?.revenue ?? y.revenue ?? 0]);
}
const slot = (f) => {
  const acc = f.kind === 'accounts' && f.fy != null ? f.fy : null;
  return acc ?? r.years.find((y) => y.events.some((e) => e.filing === f))?.fy ?? -1;
};
const first = r.years[0].fy;
for (const f of r.filings) lines.push(['filing', f.id, f.form, slot(f) < 0 ? -1 : slot(f) - first, f.dropped ?? '-']);
for (const f of r.findings) lines.push(['finding', f.number, f.group, f.title, f.was ?? '-', f.now ?? '-']);
const wrong = r.findings.find((f) => f.type === 'wrong-unit').filings[0];
lines.push(['trace', wrong.id, wrong.raw.filed, wrong.raw.financial_year, wrong.raw.unit, wrong.raw.revenue, wrong.raw.profit, money(wrong.unitFix.revenue), money(wrong.revenue)]);
writeFileSync(new URL('../video/data.tsv', import.meta.url), lines.map((l) => l.join('\t')).join('\n') + '\n');
