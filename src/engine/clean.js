// Step 3. Decide which filings to rely on, and record a finding for every decision.
// Each check is its own small function. It looks at any company's data; no filing ID is written in here.
//
// A finding is: { type, group, title, found, did, check, filings, fy, was, now }
//   years: the financial years it touches, so the chart and timeline can point to it
//   group: 'verify'  a judgement a person should confirm against the original document
//          'missing' something that should be here and is not
//          'fixed'   cleaned up with no real doubt
//          'note'    not an error, but it changes how to read the story

import { UNITS, toRupees } from './normalise.js';
import { fyLabel, fyEnd, usualDue, extendedDue } from './years.js';
import { money, plain, day, list, count } from './format.js';

export function clean({ filings, unreadable }, today) {
  const ctx = { today, all: filings, live: [...filings], findings: [], unreadable };
  for (const step of [
    unreadableRows, dateFormats, badDates, duplicates, badYears, reusedIds, badFields,
    revisions, mixedUnits, wrongUnits, oddEnds, impossibleProfit, loanOrder, directorOrder,
    missingAccounts, missingReturns, lateAccounts, shortFirstYear, listOrder,
  ]) step(ctx);
  const rank = { verify: 0, missing: 1, fixed: 2, note: 3 };
  ctx.findings = ctx.findings
    .map((f, i) => ({ ...f, i }))
    .sort((a, b) => rank[a.group] - rank[b.group] || a.i - b.i)
    .map(({ i, ...f }, n) => ({ ...f, number: n + 1, years: f.fy != null ? [f.fy] : (f.years ?? []) }));
  return ctx;
}

const add = (ctx, f) => ctx.findings.push({ filings: [], fy: null, was: null, now: null, check: null, ...f });
const ref = (f) => f.id ?? `Row ${f.position + 1}`;
const refs = (fs) => (fs.length > 4 ? `${fs.slice(0, 3).map(ref).join(', ')} and ${fs.length - 3} more` : list(fs.map(ref)));
const accounts = (ctx) => ctx.live.filter((f) => f.kind === 'accounts' && f.fy != null && !f.fyDoubt);
const started = (ctx) => ctx.live.find((f) => f.kind === 'incorporation' && f.date && !f.dateDoubt);
// Written out because Object.groupBy is missing on phones from before 2024.
const groupBy = (items, key) => items.reduce((g, x) => { (g[key(x)] ??= []).push(x); return g; }, Object.create(null));
const byFy = (a, b) => a.fy - b.fy;

/* ---------- rows, dates and duplicates ---------- */

function unreadableRows(ctx) {
  if (!ctx.unreadable.length) return;
  add(ctx, {
    type: 'unreadable', group: 'verify',
    title: `${count(ctx.unreadable.length, 'row')} could not be read`,
    found: `${ctx.unreadable.length === 1 ? 'One entry in the list is' : 'Some entries in the list are'} not a filing at all.`,
    did: 'We left them out.',
    check: 'Download the file again. If it is the same, ask whoever made it.',
  });
}

function dateFormats(ctx) {
  const odd = ctx.live.filter((f) => f.dateStyle === 'day-first' && f.date);
  if (!odd.length) return;
  const unsure = odd.some((f) => Number(f.date.slice(8)) <= 12);
  add(ctx, {
    type: 'date-format', group: 'fixed', filings: odd,
    years: odd.map((f) => f.fy).filter((y) => y != null),
    title: odd.length === 1 ? 'One date is written differently' : `${odd.length} dates are written differently`,
    found: `${refs(odd)} ${odd.length === 1 ? 'uses' : 'use'} day/month/year. The rest use year-month-day.`,
    did: unsure ? 'We read them day first, the way dates are written in India.' : 'We read it day first. It can’t be month first, because no month has that number.',
    was: String(odd[0].raw.filed), now: day(odd[0].date),
  });
}

function badDates(ctx) {
  const bad = ctx.live.filter((f) => !f.date);
  if (bad.length) add(ctx, {
    type: 'bad-date', group: 'verify', filings: bad,
    title: `${count(bad.length, 'filing')} ${bad.length === 1 ? 'has' : 'have'} no usable date`,
    found: `${refs(bad)}: the date is missing or is not a real date.`,
    did: 'We kept what the filing says but did not place it by date.',
    check: 'Look up the filing date on the original document.',
  });
  const future = ctx.live.filter((f) => f.date > ctx.today);
  if (future.length) {
    future.forEach((f) => { f.dateDoubt = true; });
    add(ctx, {
      type: 'future-date', group: 'verify', filings: future,
      title: `${count(future.length, 'filing')} ${future.length === 1 ? 'is' : 'are'} dated in the future`,
      found: `${refs(future)}: the date, ${day(future[0].date)}${future.length > 1 ? ' for the first of them' : ''}, has not happened yet.`,
      did: 'We marked the date as unclear.',
      check: 'Compare with the date on the original document.',
    });
  }
  const start = started(ctx);
  if (!start) return;
  const dated = ctx.live.filter((f) => f.date && !f.dateDoubt && f !== start);
  const early = dated.filter((f) => f.date < start.date);
  if (early.length > 1 && early.length > dated.length / 2) {
    start.dateDoubt = true;
    add(ctx, {
      type: 'start-date', group: 'verify', filings: [start],
      title: 'The registration date looks wrong',
      found: `${ref(start)} says the company was registered on ${day(start.date)}, but most of its filings are older than that.`,
      did: 'We don’t use the registration date.',
      check: 'Check the date on the certificate of incorporation.',
    });
    return;
  }
  if (early.length) {
    early.forEach((f) => { f.dateDoubt = true; });
    add(ctx, {
      type: 'before-start', group: 'verify', filings: early,
      title: `${count(early.length, 'filing')} ${early.length === 1 ? 'is' : 'are'} dated before the company existed`,
      found: `${refs(early)} ${early.length === 1 ? 'is' : 'are'} dated before ${day(start.date)}, when the company was registered.`,
      did: 'We marked the date as unclear.',
      check: 'Compare with the date on the original document.',
    });
  }
}

const same = (a, b) => {
  const strip = ({ filed, ...rest }) => JSON.stringify(Object.entries(rest).sort(([x], [y]) => (x < y ? -1 : 1)));
  return a.date === b.date && strip(a.raw) === strip(b.raw);
};

function duplicates(ctx) {
  const seen = new Map();
  const dropped = [];
  for (const f of ctx.live) {
    if (!f.id) continue;
    const first = (seen.get(f.id) ?? []).find((g) => same(f, g));
    if (first) { f.dropped = 'duplicate'; dropped.push(f); }
    else seen.set(f.id, [...(seen.get(f.id) ?? []), f]);
  }
  if (!dropped.length) return;
  ctx.live = ctx.live.filter((f) => !f.dropped);
  add(ctx, {
    type: 'duplicate', group: 'fixed', filings: dropped, fy: dropped.length === 1 ? dropped[0].fy : null,
    title: dropped.length === 1 ? 'One filing is listed twice' : `${dropped.length} filings are listed twice`,
    found: `${refs(dropped)} ${dropped.length === 1 ? 'appears' : 'appear'} more than once with the same number, date and figures.`,
    did: 'We counted it once.',
    was: dropped.length === 1 ? 'Listed 2 times' : null, now: dropped.length === 1 ? 'Counted once' : null,
  });
}

/** A yearly paper can't be for a year before the company, or be filed before its year is over. */
function badYears(ctx) {
  const start = started(ctx);
  const yearly = ctx.live.filter((f) => (f.kind === 'accounts' || f.kind === 'annual-return') && f.fy != null);
  const odd = yearly.filter((f) => (start && fyEnd(f.fy) < start.date) || (f.date && !f.dateDoubt && f.date <= fyEnd(f.fy)));
  if (!odd.length) return;
  odd.forEach((f) => { f.fyDoubt = true; });
  const eg = odd[0];
  add(ctx, {
    type: 'bad-year', group: 'verify', filings: odd,
    title: odd.length === 1 ? `A filing for ${fyLabel(eg.fy)} can’t be right` : `${odd.length} filings are for years that can’t be right`,
    found: start && fyEnd(eg.fy) < start.date
      ? `${ref(eg)} is for ${fyLabel(eg.fy)}, before the company was registered on ${day(start.date)}.`
      : `${ref(eg)} is for ${fyLabel(eg.fy)} but was filed on ${day(eg.date)}, before that year was over.`,
    did: `We left ${odd.length === 1 ? 'it' : 'them'} out of the yearly figures.`,
    check: 'Check the financial year on the original document.',
  });
}

function reusedIds(ctx) {
  const groups = Object.values(groupBy(ctx.live.filter((f) => f.id), (f) => f.id)).filter((g) => g.length > 1);
  if (!groups.length) return;
  add(ctx, {
    type: 'reused-id', group: 'verify', filings: groups.flat(),
    title: `${count(groups.length, 'filing number')} ${groups.length === 1 ? 'is' : 'are'} used for different filings`,
    found: `${list(groups.slice(0, 3).map((g) => g[0].id))}: the same number is on filings that don’t match.`,
    did: 'We kept them all, because we can’t tell which is right.',
    check: 'Look up the number on the MCA portal.',
  });
}

function badFields(ctx) {
  const bad = ctx.live.filter((f) => f.bad.length);
  if (!bad.length) return;
  const names = { unit: 'unit', revenue: 'revenue', profit: 'profit', raised_inr: 'amount raised', amount_inr: 'loan amount', capital_inr: 'starting capital', shares: 'number of shares', shareholders: 'number of shareholders' };
  const what = [...new Set(bad.flatMap((f) => f.bad))].map((b) => names[b]);
  add(ctx, {
    type: 'bad-field', group: 'verify', filings: bad, years: bad.map((f) => f.fy).filter((y) => y != null),
    title: `${count(bad.length, 'filing')} ${bad.length === 1 ? 'has' : 'have'} a missing or unreadable figure`,
    found: `${refs(bad)}: we could not read the ${list(what)}.`,
    did: 'We show those figures as not known. We did not fill them in.',
    check: 'Read the figure from the original document.',
  });
}

/* ---------- accounts: which version, which unit ---------- */

function revisions(ctx) {
  const groups = Object.values(groupBy(accounts(ctx), (f) => f.fy)).filter((g) => g.length > 1);
  for (const g of groups) {
    const order = [...g].sort((a, b) => a.revised - b.revised || (a.date ?? '').localeCompare(b.date ?? ''));
    const keep = order.at(-1);
    const old = order.slice(0, -1);
    old.forEach((f) => { f.dropped = 'replaced'; f.replacedBy = keep; });
    keep.replaces = old;
    const prev = old.at(-1);
    add(ctx, {
      type: 'revised', group: keep.revised ? 'fixed' : 'verify', filings: [...old, keep], fy: keep.fy,
      title: `${fyLabel(keep.fy)} accounts were filed ${g.length === 2 ? 'twice' : `${g.length} times`}`,
      found: `${ref(prev)} says revenue ${money(prev.revenue)}, profit ${money(prev.profit)}. ${ref(keep)}, filed ${day(keep.date)}${keep.revised ? ' and marked “Revised”' : ''}, says ${money(keep.revenue)} and ${money(keep.profit)}.`,
      did: keep.revised ? 'We used the revised version, since it replaces the first.' : 'Neither is marked as revised, so we used the later one.',
      check: keep.revised ? null : 'Confirm which set of accounts is final.',
      was: money(prev.revenue), now: money(keep.revenue),
    });
  }
  ctx.live = ctx.live.filter((f) => !f.dropped);
}

function mixedUnits(ctx) {
  const list_ = accounts(ctx).filter((f) => f.unit);
  const size = (f) => UNITS[f.unit];
  const units = groupBy(list_, size);
  const kinds = Object.keys(units);
  if (kinds.length < 2) return;
  const main = kinds.sort((a, b) => units[b].length - units[a].length)[0];
  const odd = list_.filter((f) => String(size(f)) !== main).sort(byFy);
  const names = [...new Set(list_.sort((a, b) => size(a) - size(b)).map((f) => f.unit))];
  const eg = odd.find((f) => f.revenue != null);
  add(ctx, {
    type: 'mixed-units', group: 'fixed', filings: odd,
    years: odd.map((f) => f.fy),
    title: `Accounts switch between ${list(names)}`,
    found: `Most are in ${units[main][0].unit}. ${odd.length > 4 ? `${odd.length} are not` : list(odd.map((f) => `${ref(f)} is in ${f.unit}`))}.${eg ? ` Read without the unit, ${plain(eg.raw.revenue)} looks nothing like its neighbours.` : ''}`,
    did: 'We converted every figure to rupees first, then compared.',
    was: eg ? `${plain(eg.raw.revenue)} ${eg.unit}` : null, now: eg ? money(eg.revenue) : null,
  });
}

// A unit is probably wrong when one year is out of line with BOTH neighbours by 20 times or more
// and another unit puts the same digits back in line. The worst case is settled first, because
// one wrong year also makes its neighbours look strange.
const OUT = Math.log(20);
const BACK = Math.log(4);

function wrongUnits(ctx) {
  const rows = accounts(ctx).filter((f) => f.revenue > 0).sort(byFy);
  for (let guard = 0; guard < rows.length; guard++) {
    let worst = null;
    for (let i = 1; i < rows.length - 1; i++) {
      const f = rows[i];
      if (f.unitFix) continue;
      const [a, b] = [rows[i - 1].revenue, rows[i + 1].revenue];
      const off = (v) => Math.min(Math.abs(Math.log(v / a)), Math.abs(Math.log(v / b)));
      const sameSide = Math.sign(Math.log(f.revenue / a)) === Math.sign(Math.log(f.revenue / b));
      if (!sameSide || off(f.revenue) < OUT) continue;
      const best = ['rupees', 'lakhs', 'crores']
        .map((unit) => ({ unit, off: Math.abs(Math.log(toRupees(f.raw.revenue, unit) / Math.sqrt(a * b))) }))
        .sort((x, y) => x.off - y.off)[0];
      if (!worst || off(f.revenue) > worst.size) worst = { f, best, size: off(f.revenue), prev: rows[i - 1], next: rows[i + 1] };
    }
    if (!worst) break;
    const { f, best, prev, next } = worst;
    const filed = { revenue: f.revenue, profit: f.profit, unit: f.unit };
    f.unitFix = { ...filed, applied: best.off < BACK };
    const drop = f.revenue < prev.revenue;
    const context = `The year before was ${money(prev.revenue)} and the year after was ${money(next.revenue)}.`;
    if (f.unitFix.applied) {
      f.revenue = toRupees(f.raw.revenue, best.unit);
      if (f.profit != null) f.profit = toRupees(f.raw.profit, best.unit);
      add(ctx, {
        type: 'wrong-unit', group: 'verify', filings: [f], fy: f.fy,
        title: `${fyLabel(f.fy)} accounts look like they have the wrong unit`,
        found: `${ref(f)} says revenue was ${plain(f.raw.revenue)} ${filed.unit}. ${context} ${drop ? `That would mean sales fell ${Math.round((1 - filed.revenue / prev.revenue) * 100)}% and came straight back.` : `That would mean sales rose ${Math.round(filed.revenue / prev.revenue)} times and fell straight back.`}`,
        did: `We read it as ${plain(f.raw.revenue)} ${best.unit}, which fits both years. The chart marks this year as our reading.`,
        check: `Open the ${fyLabel(f.fy)} accounts and check the unit at the top of the profit and loss page.`,
        was: money(filed.revenue), now: money(f.revenue),
      });
    } else {
      add(ctx, {
        type: 'odd-figure', group: 'verify', filings: [f], fy: f.fy,
        title: `${fyLabel(f.fy)} revenue is far out of line`,
        found: `${ref(f)} says ${money(f.revenue)}. ${context}`,
        did: 'No other unit explains it, so we show it as filed.',
        check: 'Compare with the original accounts.',
      });
    }
  }
}

/** The first and last years have one neighbour, which is not enough to correct them. We only raise a flag. */
function oddEnds(ctx) {
  const rows = accounts(ctx).filter((f) => f.revenue > 0).sort(byFy);
  if (rows.length < 2) return;
  const ends = rows.length === 2 ? [[rows[1], rows[0]]] : [[rows[0], rows[1]], [rows.at(-1), rows.at(-2)]];
  for (const [f, near] of ends) {
    if (Math.abs(Math.log(f.revenue / near.revenue)) < OUT) continue;
    add(ctx, {
      type: 'odd-figure', group: 'verify', filings: [f], fy: f.fy,
      title: `${fyLabel(f.fy)} revenue is far out of line`,
      found: `${ref(f)} says ${plain(f.raw.revenue)} ${f.unit}, which is ${money(f.revenue)}. The nearest year on file, ${fyLabel(near.fy)}, was ${money(near.revenue)}.`,
      did: 'We show it as filed. With only one year beside it, we can’t tell a wrong unit from a real change.',
      check: 'Check the unit on the original accounts.',
    });
  }
}

function impossibleProfit(ctx) {
  const odd = accounts(ctx).filter((f) => f.revenue != null && f.profit != null && f.profit > f.revenue).sort(byFy);
  if (!odd.length) return;
  add(ctx, {
    type: 'profit-over-revenue', group: 'verify', filings: odd, fy: odd.length === 1 ? odd[0].fy : null,
    title: 'Profit is higher than revenue',
    found: `${refs(odd)}: profit is more than total sales. That needs a large one-off gain, or it is an error.`,
    did: 'We show the figures as filed.',
    check: 'Look for “other income” in the original accounts.',
  });
}

/* ---------- loans and directors ---------- */

function loanOrder(ctx) {
  const key = (f) => `${f.lender}|${f.amount}`;
  const open = groupBy(ctx.live.filter((f) => f.kind === 'loan-taken'), key);
  const unknown = [];
  const early = [];
  for (const r of ctx.live.filter((f) => f.kind === 'loan-repaid')) {
    const match = open[key(r)] ?? [];
    const loan = match.find((t) => t.date && r.date && t.date <= r.date) ?? match[0];
    if (!loan) { unknown.push(r); continue; }
    match.splice(match.indexOf(loan), 1);
    loan.repaidBy = r;
    if (r.date && loan.date && !r.dateDoubt && !loan.dateDoubt && r.date < loan.date) early.push([r, loan]);
  }
  if (unknown.length) add(ctx, {
    type: 'loan-unknown', group: 'verify', filings: unknown,
    title: unknown.length === 1 ? 'A loan was repaid that we never saw taken' : `${unknown.length} loans were repaid that we never saw taken`,
    found: unknown.length === 1
      ? `${ref(unknown[0])} repays ${money(unknown[0].amount)} to ${unknown[0].lender ?? 'a lender'}, but no matching loan is on the list.`
      : `${refs(unknown)} repay loans that are not on the list.`,
    did: `We show the ${unknown.length === 1 ? 'repayment on its own' : 'repayments on their own'}.`,
    check: 'Look for earlier loan filings.',
  });
  if (!early.length) return;
  early.forEach(([r]) => { r.dateDoubt = true; });
  const byId = numbered(ctx);
  early.forEach(([r]) => { r.window = idWindow(byId, r); });
  if (early.length > 3) {
    add(ctx, {
      type: 'loan-order', group: 'verify', filings: early.map(([r]) => r),
      title: `${early.length} loans were repaid before they were taken`,
      found: `${refs(early.map(([r]) => r))} are dated before the loans they repay.`,
      did: 'We don’t trust those repayment dates, so they are not placed in any year.',
      check: 'Check the dates on the repayment filings.',
    });
    return;
  }
  for (const [r, loan] of early) {
    const gap = r.window;
    add(ctx, {
      type: 'loan-order', group: 'verify', filings: [r, loan],
      title: 'The loan was repaid before it was taken',
      found: `${ref(r)} says ${money(r.amount)} was repaid to ${r.lender ?? 'the lender'} on ${day(r.date)}. ${ref(loan)} says the same amount was borrowed on ${day(loan.date)}, ${apart(r.date, loan.date)} later.`,
      did: `We don’t trust the repayment date, so it is not placed in any year.${gap ? ` Its filing number falls between ${gap.before} and ${gap.after}, so it was probably filed between ${day(gap.from)} and ${day(gap.to)}.` : ''}`,
      check: 'Check the date on the repayment filing. It could also belong to an earlier loan that is not on this list.',
      was: day(r.date), now: 'Date unclear',
    });
  }
}

const idNumber = (f) => { const m = f.id?.match(/(\d+)$/); return m ? Number(m[1]) : null; };

const numbered = (ctx) => ctx.all
  .filter((f) => f.date && !f.dateDoubt && idNumber(f) != null)
  .map((f) => ({ n: idNumber(f), id: f.id, date: f.date }))
  .sort((a, b) => a.n - b.n);

/** Filing numbers go up over time, so the neighbours of a number tell us roughly when it was filed. */
function idWindow(rows, f) {
  const n = idNumber(f);
  if (n == null) return null;
  let [lo, hi] = [0, rows.length]; // first row whose number is n or more
  while (lo < hi) { const mid = (lo + hi) >> 1; if (rows[mid].n < n) lo = mid + 1; else hi = mid; }
  const [before, after] = [rows[lo - 1], rows.slice(lo, lo + 20).find((r) => r.n > n)];
  return before && after && before.date <= after.date && f.date < before.date
    ? { before: before.id, after: after.id, from: before.date, to: after.date } : null;
}

const apart = (a, b) => { const n = monthsBetween(a, b); return n < 1 ? 'less than a month' : count(n, 'month'); };

const monthsBetween = (a, b) => {
  const [y1, m1, d1] = a.split('-').map(Number);
  const [y2, m2, d2] = b.split('-').map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
};

function directorOrder(ctx) {
  const start = ctx.live.find((f) => f.kind === 'incorporation');
  if (!start) return;
  const known = new Set([...start.directors, ...ctx.live.filter((f) => f.kind === 'director-joined').map((f) => f.name)]);
  const odd = ctx.live.filter((f) => f.kind === 'director-left' && f.name && !known.has(f.name));
  if (!odd.length) return;
  add(ctx, {
    type: 'director-unknown', group: 'verify', filings: odd,
    title: 'Someone left who was never listed as joining',
    found: `${list(odd.slice(0, 3).map((f) => f.name))} left the board, but no filing shows them joining.`,
    did: 'We show the exit as filed.',
    check: 'Look for a missing “Director joined” filing.',
  });
}

/* ---------- gaps, late filings and context ---------- */

const span = (ctx) => {
  const ys = accounts(ctx).map((f) => f.fy);
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
};
const range = ([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function yearsText(ys) {
  return ys.length > 6 ? `${ys.length} years, from ${fyLabel(ys[0])} to ${fyLabel(ys.at(-1))}` : list(ys.map(fyLabel));
}

function missingAccounts(ctx) {
  const s = span(ctx);
  if (!s) {
    add(ctx, { type: 'no-accounts', group: 'missing', title: 'There are no accounts in this file', found: 'No filing gives revenue or profit for a financial year.', did: 'We show the other events, without a chart.', check: 'Look for the yearly accounts (form AOC-4).' });
    return;
  }
  const have = new Set(accounts(ctx).map((f) => f.fy));
  const gaps = range(s).filter((y) => !have.has(y));
  ctx.missingAccounts = gaps;
  if (!gaps.length) return;
  add(ctx, {
    type: 'missing-accounts', group: 'missing', years: gaps,
    title: gaps.length === 1 ? `No accounts for ${fyLabel(gaps[0])}` : `No accounts for ${count(gaps.length, 'year')}`,
    found: `Every company must file accounts each year. Nothing is on the list for ${yearsText(gaps)}.`,
    did: 'We left a gap and did not estimate a figure.',
    check: 'Ask the company for these accounts, or check whether they were filed at all.',
    was: null, now: null,
  });
}

function missingReturns(ctx) {
  const s = span(ctx);
  if (!s) return;
  const have = new Set(ctx.live.filter((f) => f.kind === 'annual-return' && !f.fyDoubt).map((f) => f.fy));
  const last = ctx.all.map((f) => (f.dateDoubt ? '' : f.date ?? '')).sort().at(-1);
  const gaps = range(s).filter((y) => !have.has(y));
  // A return that was not yet due when the list ends is not missing.
  const notDue = gaps.filter((y) => (extendedDue(y) ?? usualDue(y)).annualReturn > last);
  const missing = gaps.filter((y) => !notDue.includes(y));
  if (!missing.length) return;
  const seen = ctx.live.filter((f) => f.kind === 'annual-return' && f.shareholders != null && f.fy != null && !f.fyDoubt).sort(byFy);
  const jump = seen.findIndex((f, i) => i && f.shareholders !== seen[i - 1].shareholders && f.fy - seen[i - 1].fy > 1);
  add(ctx, {
    type: 'missing-returns', group: 'missing',
    title: `${count(missing.length, 'annual return')} ${missing.length === 1 ? 'is' : 'are'} missing`,
    found: `There is no annual return for ${yearsText(missing)}.${jump > 0 ? ` In that gap the company went from ${seen[jump - 1].shareholders} shareholders to ${seen[jump].shareholders}.` : ''}`,
    did: `${jump > 0 ? 'We show both counts but can’t say when the new owners came in.' : 'We show the returns we have.'}${notDue.length ? ` We did not count ${list(notDue.map(fyLabel))}: the list ends on ${day(last)}, before that return was due.` : ''}`,
    check: 'Look for these returns (form MGT-7). They name the shareholders.',
  });
}

function lateAccounts(ctx) {
  const first = (f) => f.replaces?.[0] ?? f;
  const late = accounts(ctx).map(first).filter((f) => f.date && f.date > usualDue(f.fy).accounts).sort(byFy);
  if (!late.length) return;
  const allowed = late.filter((f) => extendedDue(f.fy) && f.date <= extendedDue(f.fy).accounts);
  if (late.length === 1 && allowed.length === 1) {
    const f = late[0];
    add(ctx, {
      type: 'late-allowed', group: 'note', filings: [f], fy: f.fy,
      title: `${fyLabel(f.fy)} accounts came in later than usual`,
      found: `${ref(f)} was filed on ${day(f.date)}. Accounts are normally in by the end of October.`,
      did: `We don’t count this against the company. Because of Covid, registrars gave companies three more months that year, which allowed filing up to ${day(extendedDue(f.fy).accounts)}.`,
    });
    return;
  }
  const real = late.filter((f) => !allowed.includes(f));
  add(ctx, {
    type: 'late', group: 'note', filings: real, fy: real.length === 1 ? real[0].fy : null,
    title: `${count(real.length, 'set')} of accounts filed late`,
    found: `${refs(real)} ${real.length === 1 ? 'was' : 'were'} filed after the end of October, the usual last date.`,
    did: 'The figures are used as normal.',
    check: 'Late filing brings a daily fee. Ask whether it was paid.',
  });
}

function shortFirstYear(ctx) {
  const start = started(ctx);
  const s = span(ctx);
  if (!start || !s) return;
  const [y, m] = start.date.split('-').map(Number);
  const months = (s[0] + 1 - y) * 12 + (4 - m);
  if (months >= 12 || months < 1) return;
  ctx.shortFirst = { fy: s[0], months };
  add(ctx, {
    type: 'short-year', group: 'note', filings: [start], fy: s[0],
    title: `${fyLabel(s[0])} was not a full year`,
    found: `The company was registered on ${day(start.date)}, so its first accounts cover under ${months} months.`,
    did: 'We don’t give a growth rate for the year after, because it would look better than it was.',
  });
}

function listOrder(ctx) {
  const dated = ctx.live.filter((f) => f.date && !f.dateDoubt);
  const out = dated.filter((f, i) => i && f.date < dated[i - 1].date);
  if (!out.length) return;
  const eg = out[0];
  const before = dated[dated.indexOf(eg) - 1];
  add(ctx, {
    type: 'order', group: 'fixed', filings: out,
    title: 'The list is not in date order',
    found: `${ref(before)} (${day(before.date)}) comes before ${ref(eg)} (${day(eg.date)}).`,
    did: 'We sorted everything by date. Accounts sit in the year they describe, not the year they were filed.',
  });
}
