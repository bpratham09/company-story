// Page start-up: get some text, run the engine, draw the result or explain what went wrong.

import { buildReport } from '../engine/index.js';
import { LIMITS, TOO_BIG } from '../engine/parse.js';
import { h, goTo } from './dom.js';
import { chart } from './chart.js';
import { opening, snapshot, yearList, findingList, filingTable } from './sections.js';

const SAMPLES = [
  { id: 'example', url: 'data/filings.json', name: 'Tarangini Packaging', about: 'The example company' },
  { id: 'long', url: 'data/samples/long.json', name: 'Very long history', about: '45 years and over 1,000 filings' },
  { id: 'messy', url: 'data/samples/messy.json', name: 'Wrong details', about: 'Bad dates, missing units, odd text' },
  { id: 'empty', url: 'data/samples/empty.json', name: 'Empty list', about: 'A company with no filings yet' },
  { id: 'broken', url: 'data/samples/broken.json', name: 'Broken file', about: 'A file cut off half way' },
];

const main = document.getElementById('main');
const nav = document.getElementById('nav');
const dialog = document.getElementById('file-dialog');
let showFiling = () => {};
let turn = 0; // the newest request wins if two files are opened quickly

/** Keeps the address in step with the page, so a reload or a copied link shows the same thing. */
const setHash = (hash) => { try { history.replaceState(null, '', hash || location.pathname + location.search); } catch { /* not allowed in some previews */ } };

function render(text, { move = false } = {}) {
  const report = buildReport(text);
  if (dialog.open) dialog.close();
  nav.hidden = !report.ok;
  if (!report.ok) return state(report.title, report.detail);
  document.title = `Company story: ${report.company.slice(0, 80)}`;
  const table = filingTable(report);
  const money = chart(report);
  showFiling = table.show;
  main.replaceChildren(...[
    h('div', { class: 'hero', id: 'summary' }, h('div', { class: 'wrap hero-grid' }, opening(report), money.el, h('div', { class: 'side' }, money.readout, snapshot(report)))),
    yearList(report), findingList(report), table.section,
  ].filter(Boolean));
  setUpNav(report);
  if (move) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
}

/** Marks the section being read in the menu, and shows how many problems there are. */
let watcher;
function setUpNav(report) {
  watcher?.disconnect();
  document.getElementById('nav-count').textContent = report.findings.length || '';
  const links = [...nav.querySelectorAll('a')];
  const mark = (id) => links.forEach((a) => {
    const on = a.hash === `#${id}`;
    if (on && !a.hasAttribute('aria-current')) nav.scrollTo?.({ left: a.offsetLeft - 60 });
    if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
  });
  const parts = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean);
  links.forEach((a) => { a.hidden = !parts.some((p) => `#${p.id}` === a.hash); });
  // A section is current while it crosses a line just under the menu.
  watcher = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) mark(e.target.id); }), { rootMargin: '-25% 0px -74% 0px' });
  parts.forEach((p) => watcher.observe(p));
}

function state(title, detail) {
  document.title = `Company story: ${title}`;
  nav.hidden = true;
  if (dialog.open) dialog.close();
  main.replaceChildren(h('div', { class: 'state wrap', role: 'alert' },
    h('h1', {}, title), h('p', {}, detail),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn solid', onclick: openDialog }, 'Open another file'),
      h('button', { type: 'button', class: 'btn', onclick: () => load('example') }, 'Show the example company'))));
  scrollTo(0, 0);
}

async function load(id, opts = { move: true }) {
  const sample = SAMPLES.find((s) => s.id === id) ?? SAMPLES[0];
  const mine = ++turn;
  if (opts.move) setHash(sample === SAMPLES[0] ? '' : `#sample-${sample.id}`);
  try {
    const res = await fetch(sample.url);
    if (!res.ok) throw new Error(String(res.status));
    const text = await res.text();
    if (mine !== turn) return;
    render(text, opts);
    if (!opts.move) jump(location.hash.slice(1));
  } catch (err) {
    if (mine !== turn) return;
    console.error(err);
    state('The filings could not be loaded', location.protocol === 'file:'
      ? 'Open this page from a web address, not straight from a folder. See the README for the one-line command.'
      : 'Check your connection and reload the page.');
  }
}

const openDialog = () => dialog.showModal();
document.getElementById('open-file').addEventListener('click', openDialog);
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

document.getElementById('file-input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const mine = ++turn;
  setHash('');
  // Very large files are refused by size, before the device tries to read them.
  if (file.size > LIMITS.bytes) return state(TOO_BIG.title, TOO_BIG.detail);
  try { const text = await file.text(); if (mine === turn) render(text, { move: true }); }
  catch { state('This file could not be opened', 'Your device did not let the page read it. Try choosing it again.'); }
});
document.getElementById('paste-go').addEventListener('click', () => { turn++; setHash(''); render(document.getElementById('paste').value, { move: true }); });

document.getElementById('samples').append(...SAMPLES.map((s) => h('li', {},
  h('button', { type: 'button', onclick: () => load(s.id) }, h('strong', {}, s.name), h('span', {}, s.about)))));

document.addEventListener('show-filing', (e) => showFiling(e.detail));

// Links to a problem open it before jumping to it.
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || a.classList.contains('skip')) return;
  e.preventDefault();
  setHash(a.getAttribute('href'));
  jump(a.getAttribute('href').slice(1));
});

function jump(id) {
  const target = id && document.getElementById(id);
  if (!target || !main.contains(target)) return;
  if (target.tagName === 'DETAILS') target.open = true;
  goTo(target);
}

// #sample-long opens a sample directly, so a state can be linked to.
const fromHash = () => location.hash.match(/^#sample-(\w+)$/)?.[1];
addEventListener('hashchange', () => { if (fromHash()) load(fromHash()); });
load(fromHash() ?? 'example', {});
