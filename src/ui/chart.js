// The chart: one tall button per financial year, holding its revenue bar and its profit bar.
// Two panels share the same years instead of two scales on one panel, which would mislead.

import { h, marker, goTo } from './dom.js';
import { money, plain, CRORE, LAKH } from '../engine/format.js';

const SHOWN = new Set(['wrong-unit', 'odd-figure', 'missing-accounts', 'revised', 'bad-field', 'profit-over-revenue']);

export function chart(report) {
  const years = report.years;
  const withMoney = years.filter((y) => y.revenue != null || y.profit != null);
  if (!withMoney.length) return { el: null, readout: null };

  let mode = 'clean';
  let picked = years.indexOf(withMoney.at(-1));

  const readout = h('div', { class: 'card readout', 'aria-live': 'polite' });
  const caption = h('p', { class: 'caption' });
  const revTitle = h('p', { class: 'panel-title rev' });
  const proTitle = h('p', { class: 'panel-title pro' });
  const bands = years.map((y, i) => band(y, i));
  const plot = h('div', { class: 'plot', role: 'group', 'aria-label': 'Revenue and profit by year. Use the left and right arrow keys to move between years.', style: { '--n': years.length } }, bands.map((b) => b.el));
  const scroller = h('div', { class: 'scroller' }, plot);

  plot.addEventListener('keydown', (e) => {
    const to = { ArrowLeft: picked - 1, ArrowRight: picked + 1, Home: 0, End: years.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    pick(Math.max(0, Math.min(years.length - 1, to)), true);
  });

  const toggle = h('div', { class: 'toggle', role: 'group', 'aria-label': 'Which numbers to show' },
    ['clean', 'filed'].map((m) => h('button', { type: 'button', 'data-mode': m, onclick: () => setMode(m) }, m === 'clean' ? 'Cleaned up' : 'As filed')));

  const el = h('section', { class: `card chart-main${years.length > 14 ? ' long' : ''}`, 'aria-labelledby': 'chart-title' },
    h('div', { class: 'chart-head' }, h('h2', { id: 'chart-title' }, 'Revenue and profit'), toggle),
    revTitle,
    years.length > 14 ? h('p', { class: 'hint' }, 'Swipe or scroll sideways for earlier years.') : null,
    h('div', { class: 'plot-wrap' }, scroller, proTitle), caption);

  setMode('clean');
  // Long histories open at the latest year.
  requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth; });
  return { el, readout };

  function band(y, i) {
    const bar = h('span', { class: `bar rev ${y.reading}` });
    const barLabel = h('span', { class: 'val' });
    const pbar = h('span', { class: 'bar pro' });
    const pLabel = h('span', { class: 'val' });
    const flags = y.findings.filter((f) => SHOWN.has(f.type));
    const el_ = h('button', { type: 'button', class: `band ${y.reading}`, onclick: () => pick(i) },
      h('span', { class: 'plot-rev' }, bar, h('span', { class: 'gap-text' }, y.filing ? 'Not readable' : 'No accounts'), barLabel, h('span', { class: 'flags' }, flags.map(marker))),
      h('span', { class: 'plot-year' }, h('span', {}, y.label.slice(0, 4)), h('span', {}, y.label.slice(4))),
      h('span', { class: 'plot-pro' }, pbar, pLabel));
    return { el: el_, bar, barLabel, pbar, pLabel };
  }

  function values(y) {
    if (mode === 'clean') return { rev: y.revenue, pro: y.profit };
    // The number as typed in the first version filed, with the unit ignored.
    const raw = (y.filing?.replaces?.[0] ?? y.filing)?.raw;
    const n = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    return { rev: n(raw?.revenue), pro: n(raw?.profit) };
  }

  function setMode(m) {
    mode = m;
    el?.classList.toggle('mode-filed', m === 'filed');
    for (const b of toggle.children) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    const vals = years.map(values);
    const max = Math.max(1, ...vals.map((v) => v.rev ?? 0));
    const up = Math.max(0, ...vals.map((v) => v.pro ?? 0));
    const down = Math.max(0, ...vals.map((v) => -(v.pro ?? 0)));
    const span = up + down || 1;
    const revUnit = unitFor(max);
    const proUnit = unitFor(Math.max(up, down));
    const show = (v, u) => (m === 'filed' ? plain(v) : (v < 0 ? '−' : '') + (Math.abs(v) / u.size).toLocaleString('en-IN', { maximumFractionDigits: Math.abs(v) / u.size >= 100 ? 0 : u.digits }));

    revTitle.textContent = m === 'filed' ? 'Revenue, number as typed' : `Revenue, ₹ ${revUnit.name}`;
    proTitle.textContent = m === 'filed' ? 'Profit or loss, number as typed' : `Profit or loss, ₹ ${proUnit.name}`;
    plot.style.setProperty('--zero', String(up / span));

    bands.forEach((b, i) => {
      const { rev, pro } = vals[i];
      const y = years[i];
      b.el.classList.toggle('empty', rev == null);
      b.bar.style.height = rev == null ? '100%' : `${Math.max(0, rev / max) * 100}%`;
      b.barLabel.textContent = rev == null ? '' : show(rev, revUnit);
      b.barLabel.style.bottom = rev == null ? '0' : `${Math.max(0, rev / max) * 100}%`;
      const p = pro ?? 0;
      b.pbar.classList.toggle('loss', p < 0);
      b.pbar.style.top = `${((up - Math.max(p, 0)) / span) * 100}%`;
      b.pbar.style.height = `${(Math.abs(p) / span) * 100}%`;
      b.pLabel.textContent = pro == null ? '' : show(pro, proUnit);
      b.pLabel.classList.toggle('below', p < 0);
      b.pLabel.style.top = `${((up - p) / span) * 100}%`;
      b.el.setAttribute('aria-label', rev == null && pro == null
        ? `${y.label}: no accounts`
        : `${y.label}: revenue ${m === 'filed' ? plain(rev ?? 'not known') : money(rev)}, ${p < 0 ? 'loss' : 'profit'} ${m === 'filed' ? plain(Math.abs(p)) : pro == null ? 'not known' : money(Math.abs(p))}`);
    });
    caption.replaceChildren(...captionFor(m, vals));
    pick(picked);
  }

  function captionFor(m, vals) {
    if (m === 'filed') {
      const top = vals.reduce((a, v, i) => ((v.rev ?? 0) > (vals[a].rev ?? 0) ? i : a), 0);
      const unit = years[top].filing?.raw.unit;
      return [`This plots the numbers exactly as typed, ignoring units.${typeof unit === 'string' ? ` ${years[top].label} was typed in ${unit}, so it ${report.findings.some((f) => f.type === 'mixed-units') ? 'swamps every other year' : 'sets the scale'}.` : ''} That is why we clean the data first.`];
    }
    const keys = [];
    if (years.some((y) => y.reading === 'our-reading')) keys.push(h('span', { class: 'key' }, h('i', { class: 'sw our' }), 'Our reading, unit looks wrong in the filing'));
    if (years.some((y) => y.findings.some((f) => SHOWN.has(f.type)))) keys.push(h('span', { class: 'key' }, h('i', { class: 'sw num' }, 'n'), 'Problem number, explained below'));
    return keys;
  }

  function pick(i, focus) {
    picked = i;
    bands.forEach((b, n) => { b.el.setAttribute('aria-pressed', String(n === i)); b.el.tabIndex = n === i ? 0 : -1; });
    if (focus) bands[i].el.focus();
    const y = years[i];
    const flags = y.findings.filter((f) => SHOWN.has(f.type));
    const loss = y.profit < 0;
    if (mode === 'filed' && y.filing) return readTyped(y);
    readout.replaceChildren(
      h('p', { class: 'ro-year' }, y.label),
      h('p', { class: 'ro-title' }, y.title),
      y.revenue == null && y.profit == null ? null : h('dl', { class: 'ro-nums' },
        h('div', {}, h('dt', {}, 'Revenue'), h('dd', {}, money(y.revenue))),
        h('div', {}, h('dt', {}, loss ? 'Loss' : 'Profit'), h('dd', { class: loss ? 'loss' : null }, y.profit == null ? 'Not known' : money(Math.abs(y.profit))))),
      y.line ? h('p', { class: 'ro-line' }, y.line) : '',
      ...flags.map((f) => h('button', { type: 'button', class: 'flag-link', onclick: () => goTo(document.getElementById(`finding-${f.number}`)) }, marker(f), h('span', {}, f.title))),
    );
    for (const n of [...readout.childNodes]) if (n.nodeType === 3) n.remove();
  }

  /** In “As filed” the panel shows the typed numbers too, so it never disagrees with the bars. */
  function readTyped(y) {
    const { rev, pro } = values(y);
    const unit = (y.filing.replaces?.[0] ?? y.filing).raw.unit;
    readout.replaceChildren(
      h('p', { class: 'ro-year' }, y.label),
      h('p', { class: 'ro-title' }, typeof unit === 'string' && unit ? `Typed in ${unit}` : 'No unit given'),
      h('dl', { class: 'ro-nums' },
        h('div', {}, h('dt', {}, 'Revenue'), h('dd', {}, rev == null ? 'Not readable' : plain(rev))),
        h('div', {}, h('dt', {}, pro < 0 ? 'Loss' : 'Profit'), h('dd', { class: pro < 0 ? 'loss' : null }, pro == null ? 'Not readable' : plain(Math.abs(pro))))),
      h('p', { class: 'ro-line' }, y.revenue == null ? 'We could not clean this one up.' : `Cleaned up, revenue is ${money(y.revenue)}.`));
  }
}

const unitFor = (max) => (max >= CRORE * 2 ? { name: 'crore', size: CRORE, digits: 2 } : max >= LAKH ? { name: 'lakh', size: LAKH, digits: 1 } : { name: '', size: 1, digits: 0 });
