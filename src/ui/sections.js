// Everything on the page apart from the chart: the opening, the years, the problems, the filings.

import { h, correction, marker, goTo } from './dom.js';
import { money, day, count, list, plain } from '../engine/format.js';
import { fyLabel } from '../engine/years.js';

/* ---------- opening ---------- */

export function opening(report) {
  const n = report.findings.length;
  const verify = report.findings.filter((f) => f.group === 'verify').length;
  return h('div', { class: 'opening' }, h('div', { class: 'lede' },
    h('p', { class: 'company' }, report.company),
    h('h1', {}, report.headline),
    report.short.length ? h('p', { class: 'short' }, report.short.join(' ')) : null,
    n ? h('p', { class: 'notice' },
      `The filings had ${count(n, 'problem or oddity', 'problems and oddities')}. `,
      verify ? `${verify === n ? 'All' : verify} ${verify === 1 ? 'needs' : 'need'} checking against the original papers. ` : 'None changes the story. ',
      h('a', { href: '#findings' }, 'See what we found')) : null));
}

export const snapshot = (report) => (report.facts.length ? h('section', { class: 'card snapshot', 'aria-labelledby': 'glance' },
  h('h2', { id: 'glance' }, 'At a glance'),
  h('dl', {}, report.facts.map((f) => h('div', {}, h('dt', {}, f.label), h('dd', {}, f.value, f.note ? h('small', {}, f.note) : null))))) : null);

/* ---------- year by year ---------- */

const phone = () => matchMedia('(max-width: 699px)').matches;
const EARLY = 12;
const EVENTS = 5;

export function yearList(report) {
  const { years, undated } = report;
  if (!years.length && !undated.length) return null;
  const cut = years.length > EARLY + 3 ? years.length - EARLY : 0;
  const items = years.map((y) => yearItem(y));
  const ol = h('ol', { class: 'years' }, items.slice(cut));
  const more = cut ? h('button', { type: 'button', class: 'btn', onclick: () => { ol.prepend(...items.slice(0, cut)); more.remove(); } }, `Show ${cut} earlier years, from ${years[0].label}`) : null;
  return h('section', { class: 'wrap block', id: 'years' },
    h('h2', {}, 'Year by year'),
    h('p', { class: 'lead' }, 'Years run from 1 April to 31 March. Dates are when each paper was filed.'),
    more, ol,
    undated.length ? h('div', { class: 'undated' },
      h('h3', {}, 'Date unclear'),
      h('ul', { class: 'events' }, capped(undated, (e) => h('li', {},
        h('span', { class: 'when' }, e.window ? `Probably ${day(e.window.from).slice(-8)} to ${day(e.window.to).slice(-8)}` : 'Not known'),
        h('span', {}, e.text, ' ', refLinks([e.filing])))))) : null);
}

function yearItem(y) {
  const loss = y.profit < 0;
  return h('li', { class: `year ${y.reading}` },
    h('p', { class: 'fy' }, y.label),
    h('div', { class: 'year-body' },
      h('h3', {}, y.title),
      y.line ? h('p', {}, y.line) : null,
      y.events.length ? h('ul', { class: 'events' }, capped(y.events, (e) => h('li', {}, h('span', { class: 'when' }, day(e.date)), h('span', {}, e.text)))) : null,
      y.findings.length ? h('p', { class: 'year-flags' }, y.findings.map((f) => h('a', { href: `#finding-${f.number}`, class: 'flag-link' }, marker(f), h('span', {}, f.title)))) : null),
    y.revenue != null || y.profit != null ? h('dl', { class: 'nums' },
      h('div', {}, h('dt', {}, 'Revenue'), h('dd', {}, money(y.revenue))),
      h('div', {}, h('dt', {}, loss ? 'Loss' : 'Profit'), h('dd', { class: loss ? 'loss' : null, 'data-l': loss ? 'Loss' : 'Profit' }, y.profit == null ? 'Not known' : money(Math.abs(y.profit))))) : null);
}

/** Draws the first few, then a batch at a time, so a huge list never freezes the page. */
function capped(items, draw, shown = EVENTS, batch = 100) {
  if (items.length <= shown + 2) return items.map(draw);
  const li = h('li', { class: 'more' }, h('button', {
    type: 'button', class: 'btn quiet',
    onclick: () => {
      const next = capped(items.slice(shown), draw, batch);
      li.replaceWith(...next);
      next[0].tabIndex = -1; next[0].focus({ preventScroll: true });
    },
  }, `Show ${Math.min(batch, items.length - shown).toLocaleString('en-IN')} more${items.length - shown > batch ? ` of ${(items.length - shown).toLocaleString('en-IN')}` : ''}`));
  return [...items.slice(0, shown).map(draw), li];
}

/* ---------- problems found ---------- */

const GROUPS = [
  ['verify', 'Check these against the original papers', 'We made a judgement here. A person should confirm it.'],
  ['missing', 'Missing from the file', 'We left these gaps open.'],
  ['fixed', 'Cleaned up', 'There is no real doubt about these.'],
  ['note', 'Good to know', 'Not errors, but they change how you read the numbers.'],
];

export function findingList(report) {
  const all = report.findings;
  return h('section', { class: 'band-bg', id: 'findings' }, h('div', { class: 'wrap block' },
    h('h2', {}, all.length ? `Problems found in the filings` : 'No problems found in the filings'),
    h('p', { class: 'lead' }, all.length
      ? 'Every time we changed, skipped or doubted something, it is listed here with the filing it came from.'
      : 'We checked dates, units, repeats, gaps and the order of events. Nothing stood out.'),
    GROUPS.map(([key, title, lead]) => {
      const fs = all.filter((f) => f.group === key);
      return fs.length ? h('div', { class: 'group' },
        h('div', { class: 'group-head' }, h('h3', {}, title), h('p', {}, lead)),
        h('div', {}, fs.map((f) => finding(f, key === 'verify' || (key === 'missing' && !phone()))))) : null;
    })));
}

function finding(f, open) {
  const pair = (dt, dd) => (dd ? [h('dt', {}, dt), h('dd', {}, dd)] : null);
  return h('details', { class: 'finding', id: `finding-${f.number}`, open },
    h('summary', {}, marker(f), h('span', { class: 'f-title' }, f.title, correction(f.was, f.now))),
    h('dl', {},
      pair('In the file', f.found),
      pair('What we did', f.did),
      pair('To be sure', f.check),
      f.filings.length ? pair('Filings', refLinks(f.filings)) : null));
}

/** Chips that jump to the original row. */
function refLinks(filings) {
  const show = filings.slice(0, 6);
  const span = h('span', { class: 'refs' }, show.map((g) => h('button', {
    type: 'button', class: 'ref', title: 'See the original row',
    onclick: () => document.dispatchEvent(new CustomEvent('show-filing', { detail: g.key })),
  }, g.id ?? `Row ${g.position + 1}`)));
  if (filings.length > 6) span.append(` and ${filings.length - 6} more`);
  return span;
}

/* ---------- all filings ---------- */

const PAGE = 25;

export function filingTable(report) {
  let query = '';
  const page = phone() ? 8 : PAGE;
  let limit = page;
  const rows = report.filings;
  const body = h('tbody');
  const status = h('p', { class: 'lead', role: 'status' });
  const more = h('button', { type: 'button', class: 'btn', onclick: () => { limit += PAGE * 2; draw(); } });
  const input = h('input', { type: 'search', id: 'filing-search', placeholder: 'Number, form or year', oninput: (e) => { query = e.target.value; limit = page; draw(); } });
  const hay = new Map(rows.map((f) => [f, JSON.stringify(f.raw).toLowerCase()]));

  function draw(openKey) {
    const q = query.trim().toLowerCase();
    const hit = q ? rows.filter((f) => hay.get(f).includes(q)) : rows;
    body.replaceChildren(...hit.slice(0, limit).flatMap((f) => row(f, f.key === openKey)));
    if (!hit.length) body.append(h('tr', { class: 'none' }, h('td', { colspan: 5 }, `No filing matches “${query.trim().slice(0, 60)}”.`)));
    status.textContent = q ? `${count(hit.length, 'filing')} of ${rows.length.toLocaleString('en-IN')}.` : `${count(rows.length, 'filing')}, in the order the file gave them. Tap a number to see the original row.`;
    more.hidden = hit.length <= limit;
    more.textContent = `Show more (${(hit.length - limit).toLocaleString('en-IN')} left)`;
  }

  function show(key) {
    const at = rows.findIndex((r) => r.key === key);
    query = rows[at].id ?? ''; input.value = query;
    // A row with no number can't be searched for, so show the list down to it.
    limit = query ? page : Math.max(page, at + 1);
    draw(key);
    goTo(query ? section : body.querySelector('.raw:not([hidden])').previousElementSibling);
  }

  const section = h('section', { class: 'wrap block', id: 'filings' },
    h('h2', {}, 'All filings, as received'),
    status,
    rows.length > 10 ? h('div', { class: 'search' }, h('label', { for: 'filing-search' }, 'Find a filing'), input) : null,
    h('table', { class: 'table' },
      h('thead', {}, h('tr', {}, ['Number', 'Filed', 'Form', 'What it says', 'Used?'].map((t) => h('th', { scope: 'col' }, t)))), body),
    more);
  draw();
  return { section, show };
}

function row(f, open) {
  const raw = h('tr', { class: 'raw', hidden: !open }, h('td', { colspan: 5 }, h('pre', { tabindex: 0 }, JSON.stringify(f.raw, null, 1).slice(0, 4000))));
  const btn = h('button', { type: 'button', class: 'ref', 'aria-expanded': String(!!open), onclick: () => { raw.hidden = !raw.hidden; btn.setAttribute('aria-expanded', String(!raw.hidden)); } }, f.id ?? `Row ${f.position + 1}`);
  const used = f.dropped === 'duplicate' ? 'No, listed twice' : f.dropped === 'replaced' ? 'No, a later version replaced it' : f.unitFix?.applied ? 'Yes, with the unit corrected' : f.dateDoubt || !f.date ? 'Yes, date unclear' : 'Yes';
  const td = (label, ...c) => h('td', { 'data-l': label }, ...c);
  return [h('tr', { class: [f.dropped && 'dropped', used === 'Yes' && 'plain'].filter(Boolean).join(' ') || null },
    td('Number', btn), td('Filed', String(f.raw.filed ?? 'No date')),
    td('Form', f.form + (f.kind === 'accounts' && f.fy != null ? ` ${fyLabel(f.fy)}` : '')),
    td('What it says', says(f)), td('Used?', used)), raw];
}

function says(f) {
  const r = f.raw;
  switch (f.kind) {
    case 'accounts': return `Revenue ${plain(r.revenue ?? 'not given')}, profit ${plain(r.profit ?? 'not given')}, ${typeof r.unit === 'string' && r.unit ? `in ${r.unit}` : 'no unit given'}${r.note ? ` (${r.note})` : ''}`;
    case 'annual-return': return `${f.shareholders ?? 'Unknown number of'} shareholders${f.fy != null ? `, ${fyLabel(f.fy)}` : ''}`;
    case 'shares': return `${plain(f.shares ?? 'Unknown number of')} shares for ${money(f.amount)}`;
    case 'loan-taken': case 'loan-repaid': return `${money(f.amount)}, ${f.lender ?? 'lender not named'}`;
    case 'incorporation': return `Capital ${money(f.amount)}, ${count(f.directors.length, 'director')}`;
    case 'director-joined': case 'director-left': return f.name ?? 'No name given';
    default: return 'See the original row';
  }
}
