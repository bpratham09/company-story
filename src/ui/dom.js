// A tiny element builder. Everything from a file goes in as text, never as HTML,
// so a company called "<script>" is just a company with an odd name.

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false).map((c) => (c instanceof Node ? c : String(c))));
  return el;
}

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function goTo(el, { focus = true } = {}) {
  el.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
  if (focus) { if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }); }
}

/** The page's signature mark: what the file said, struck out, then what we show. */
export const correction = (was, now) =>
  was && now ? h('p', { class: 'fix' }, h('del', {}, was), ' ', h('ins', {}, now)) : null;

export const marker = (finding) => h('span', { class: `mark ${finding.group}`, 'aria-hidden': 'true' }, finding.number);
