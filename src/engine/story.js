// Step 4. Write the story: one headline, a short version, and one entry per financial year.

import { fyLabel, fyOfDate } from './years.js';
import { money, day, monthYear, list, change, percent, count, CRORE } from './format.js';

export function tell(ctx, company) {
  const { live, findings } = ctx;
  const yearly = (f) => f.kind === 'accounts' && f.fy != null && !f.fyDoubt;
  const acc = live.filter(yearly);
  const start = live.find((f) => f.kind === 'incorporation' && !f.dateDoubt);
  const events = live.filter((f) => !yearly(f));
  const placed = events.filter((f) => yearOf(f) != null);
  const undated = events.filter((f) => yearOf(f) == null);

  const all = [...acc.map((f) => f.fy), ...placed.map(yearOf)];
  if (!all.length) return { company: company ?? 'Unnamed company', years: [], undated: undated.map(eventText), headline: 'These filings can’t be placed in any year', short: [], board: board(live), facts: facts(live, start, []) };

  const [first, last] = [Math.min(...all), Math.max(...all)];
  const years = [];
  let prev = null; // last year that has a revenue figure
  let best = 0;
  let everProfit = false;
  for (let fy = first; fy <= last; fy++) {
    const f = acc.find((x) => x.fy === fy);
    const y = {
      fy, label: fyLabel(fy), filing: f ?? null,
      revenue: f?.revenue ?? null, profit: f?.profit ?? null,
      events: placed.filter((e) => yearOf(e) === fy).sort(byDate).map(eventText),
      findings: findings.filter((x) => x.years.includes(fy)),
      reading: f?.unitFix?.applied ? 'our-reading' : f?.replaces ? 'revised' : f ? 'as-filed' : 'missing',
      expected: !!acc.length && fy >= Math.min(...acc.map((a) => a.fy)) && fy <= Math.max(...acc.map((a) => a.fy)),
    };
    y.margin = y.revenue > 0 && y.profit != null ? y.profit / y.revenue : null;
    y.prev = prev;
    y.shortBase = ctx.shortFirst?.fy === prev?.fy && prev != null;
    y.change = prev && y.revenue != null && !y.shortBase ? change(prev.revenue, y.revenue) : null;
    y.title = title(y, { start, prev, best, everProfit });
    y.line = line(y);
    years.push(y);
    if (y.revenue != null) { prev = y; best = Math.max(best, y.revenue); }
    if (y.profit > 0) everProfit = true;
  }

  return {
    company: company ?? 'Unnamed company',
    years, undated: undated.sort(byDate).map(eventText),
    board: board(live), facts: facts(live, start, acc), headline: headline(years), short: shortVersion(years, live, start),
  };
}

const byDate = (a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.position - b.position;

function yearOf(f) {
  if (f.dateDoubt || f.fyDoubt) return null;
  if (f.kind === 'annual-return' && f.fy != null) return f.fy;
  return f.date ? fyOfDate(f.date) : null;
}

function title(y, { start, prev, best, everProfit }) {
  if (start?.date && fyOfDate(start.date) === y.fy) return 'The company starts';
  if (y.filing && y.revenue == null) return 'Accounts filed, but revenue is not readable';
  if (y.revenue == null) return y.expected ? 'No accounts on file' : 'No accounts, other filings only';
  const c = y.change;
  const lost = y.profit != null && y.profit < 0;
  const past = [100, 50, 10, 5, 1].map((n) => n * CRORE).find((m) => y.revenue >= m && best < m && best > 0);
  if (prev && lost && prev.profit > 0) return c < 0 ? 'Sales slip and profit turns to loss' : 'Profit turns to loss';
  if (!everProfit && y.profit > 0 && prev) return 'First profit';
  if (prev && prev.profit < 0 && y.profit > 0) return c >= 0.9 ? 'Back in profit, with sales doubled' : 'Back in profit';
  if (past && past >= 10 * CRORE) return `Sales pass ${money(past)}`;
  if (c >= 1) return 'Sales more than double';
  if (c >= 0.05) return `Sales grow ${percent(c)}`;
  if (c != null && c > -0.05) return 'Sales hold steady';
  if (c != null) return `Sales fall ${percent(c)}`;
  return lost ? 'A year of losses' : 'The first accounts on file';
}

function line(y) {
  if (y.revenue == null) return y.expected ? 'We don’t know what the company earned this year.' : null;
  const parts = [];
  if (y.change != null) {
    const gap = y.fy - y.prev.fy;
    const than = gap === 1 ? 'the year before' : `${y.prev.label}, the last year on file`;
    if (y.change >= 1) parts.push(`Sales were ${(y.revenue / y.prev.revenue).toFixed(1).replace('.0', '')} times ${than}.`);
    else if (Math.abs(y.change) < 0.005) parts.push(`Sales were the same as ${than}.`);
    else parts.push(`Sales were ${percent(y.change)} ${y.change > 0 ? 'higher' : 'lower'} than ${than}.`);
  } else if (y.shortBase && y.fy === y.prev.fy + 1) {
    parts.push('This was its first full year.');
  }
  if (y.margin != null && Math.abs(y.margin) <= 1) {
    const per = Math.abs(y.margin * 100);
    const n = per < 10 ? Number(per.toFixed(1)) : Math.round(per);
    if (n === 0) parts.push('It broke even.');
    else parts.push(`It ${y.margin < 0 ? 'lost' : 'kept'} ₹${n} on every ₹100 of sales.`);
  }
  return parts.join(' ');
}

function eventText(f) {
  const when = f.dateDoubt || f.fyDoubt ? null : f.date;
  const base = { filing: f, date: when };
  switch (f.kind) {
    case 'incorporation':
      return { ...base, icon: 'start', text: `Registered${f.amount != null ? ` with ${money(f.amount)} of capital` : ''}${f.directors.length ? `. Directors: ${list(f.directors)}` : ''}.` };
    case 'shares': {
      const per = f.amount && f.shares ? f.amount / f.shares : null;
      return { ...base, icon: 'money', text: `Raised ${money(f.amount)}${f.shares ? ` by issuing ${f.shares.toLocaleString('en-IN')} new shares${per ? `, at ₹${per.toLocaleString('en-IN', { maximumFractionDigits: 2 })} each` : ''}` : ' from new shares'}.` };
    }
    case 'loan-taken':
      return { ...base, icon: 'loan', text: `Borrowed ${money(f.amount)}${f.lender ? ` from ${f.lender}` : ''}.` };
    case 'loan-repaid':
      return { ...base, icon: 'loan', text: `Repaid ${money(f.amount)}${f.lender ? ` to ${f.lender}` : ''}.`, window: f.window };
    case 'director-joined':
      return { ...base, icon: 'person', text: `${f.name ?? 'A director (name not given)'} joined as director.` };
    case 'director-left':
      return { ...base, icon: 'person', text: `${f.name ?? 'A director (name not given)'} left the board.` };
    case 'annual-return':
      return { ...base, icon: 'person', text: f.shareholders != null ? `Annual return lists ${count(f.shareholders, 'shareholder')}.` : 'Annual return filed.' };
    case 'accounts':
      return { ...base, icon: 'other', text: f.fyDoubt ? `Accounts for ${fyLabel(f.fy)}: revenue ${money(f.revenue)}, profit ${money(f.profit)}.` : 'Accounts filed, but the financial year is not readable.' };
    default:
      return { ...base, icon: 'other', text: `Other filing: ${f.form}.` };
  }
}

function board(live) {
  const on = new Set();
  for (const f of [...live].sort(byDate)) {
    if (f.kind === 'incorporation') f.directors.forEach((n) => on.add(n));
    if (f.kind === 'director-joined' && f.name) on.add(f.name);
    if (f.kind === 'director-left') on.delete(f.name);
  }
  return [...on];
}

/** The company at a glance: only what the filings say, with where or when it comes from. */
function facts(live, start, acc) {
  const out = [];
  const say = (label, value, note = null) => out.push({ label, value, note });
  const sum = (fs) => fs.reduce((s, f) => s + (f.amount ?? 0), 0);
  if (start?.date) say('Registered', day(start.date));
  const on = board(live);
  if (on.length) say(on.length === 1 ? 'Director' : 'Directors', on.length > 3 ? `${on.length} people` : list(on));
  const returns = live.filter((f) => f.kind === 'annual-return' && f.shareholders != null && f.fy != null && !f.fyDoubt).sort((a, b) => a.fy - b.fy);
  if (returns.length) say('Shareholders', String(returns.at(-1).shareholders), `In the ${fyLabel(returns.at(-1).fy)} annual return`);
  const issues = live.filter((f) => f.kind === 'shares' && f.amount);
  if (issues.length) say('Raised from shares', money(sum(issues)), issues.length > 1 ? `In ${issues.length} rounds` : issues[0].date && !issues[0].dateDoubt ? `In ${monthYear(issues[0].date)}` : null);
  const loans = live.filter((f) => f.kind === 'loan-taken' && f.amount);
  if (loans.length) {
    const back = loans.filter((f) => f.repaidBy);
    const r = back[0]?.repaidBy;
    say('Borrowed', money(sum(loans)), loans.length > 1
      ? `${loans.length} loans, ${back.length || 'none'} with a repayment on file`
      : !r ? 'No repayment on file' : r.dateDoubt || !r.date ? 'Repayment on file, date unclear' : `Repaid ${monthYear(r.date)}`);
  }
  const last = [...acc].sort((a, b) => a.fy - b.fy).at(-1);
  if (last) say('Latest accounts', fyLabel(last.fy), last.date && !last.dateDoubt ? `Filed ${day(last.date)}` : null);
  return out;
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const inYears = (n) => `${WORDS[n] ?? n} ${n === 1 ? 'year' : 'years'}`;

function headline(years) {
  const known = years.filter((y) => y.revenue != null);
  if (!known.length) return 'The filings give no sales figures';
  const [a, b] = [known[0], known.at(-1)];
  if (a === b) return `Sales were ${money(a.revenue)} in ${a.label}`;
  const n = b.fy - a.fy;
  const c = change(a.revenue, b.revenue);
  const verb = c == null ? 'went' : c > 0.05 ? 'grew' : c < -0.05 ? 'fell' : 'stayed level,';
  return `Sales ${verb} from ${money(a.revenue)} to ${money(b.revenue)} in ${inYears(n)}`;
}

function shortVersion(years, live, start) {
  const out = [];
  const known = years.filter((y) => y.revenue != null);
  if (start?.date) {
    out.push(`The company started in ${monthYear(start.date)}${start.amount != null ? ` with ${money(start.amount)}` : ''}${start.directors.length && start.directors.length < 4 ? `${start.amount != null ? ' and' : ' with'} ${start.directors.length === 1 ? 'one director' : `${WORDS[start.directors.length]} directors`}, ${list(start.directors)}` : ''}.`);
  }
  const raised = live.filter((f) => f.kind === 'shares' && f.amount && f.date && !f.dateDoubt);
  const loans = live.filter((f) => f.kind === 'loan-taken' && f.amount && f.date && !f.dateDoubt);
  const say = (fs, one, many) => !fs.length ? null : fs.length === 1
    ? `${one} ${money(fs[0].amount)} in ${fs[0].date.slice(0, 4)}`
    : `${many} ${money(fs.reduce((s, f) => s + f.amount, 0))} in ${fs.length} rounds`;
  const funds = list([say(raised, 'raised', 'raised'), say(loans, 'borrowed', 'borrowed')]);
  if (funds) out.push(`It ${funds}.`);

  const losses = known.filter((y) => y.profit < 0);
  const last = known.at(-1);
  const worst = [...losses].sort((a, b) => a.profit - b.profit)[0];
  if (worst) {
    const fell = worst.change < -0.005 ? `sales fell ${percent(worst.change)} and ` : '';
    out.push(`${worst.label} was its hardest year: ${fell}it lost ${money(-worst.profit)}.`);
  }
  if (last && last.profit != null && last !== worst) {
    const lastLoss = losses.at(-1);
    const after = lastLoss ? known.filter((y) => y.fy > lastLoss.fy) : known;
    if (last.profit < 0) out.push(`It lost ${money(-last.profit)} in ${last.label}, the latest year on file.`);
    else if (lastLoss && lastLoss !== worst) out.push(`Its latest loss was in ${lastLoss.label}. It made ${money(last.profit)} in ${last.label}, the latest year on file.`);
    else if (after.length > 1) out.push(`Every set of accounts ${lastLoss ? 'since then' : 'on file'} shows a profit, reaching ${money(last.profit)} in ${last.label}.`);
    else out.push(`It made ${money(last.profit)} in ${last.label}, the latest year on file.`);
  }
  return out;
}
