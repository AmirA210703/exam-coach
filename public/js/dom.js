// Small DOM helpers. Question text is authored in this repository and may contain
// markup, so it is set with `html`; anything a student types is always set as text.

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value') el.value = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const kid of kids) {
    if (kid === null || kid === undefined || kid === false) continue;
    if (Array.isArray(kid)) append(el, kid);
    else el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function clock(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function ago(t, now = Date.now()) {
  if (!t) return 'never';
  const mins = Math.round((now - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

/** Render a result set ({columns, rows}) as a table, capped for display. */
export function resultTable(result, cap = 12) {
  if (!result.columns.length) return h('p', { class: 'muted' }, 'The query ran but returned no rows.');
  const fmt = (v) => {
    if (v === null || v === undefined) return h('span', { class: 'null' }, 'NULL');
    if (typeof v === 'number' && !Number.isInteger(v)) return String(Math.round(v * 10000) / 10000);
    return String(v);
  };
  const shown = result.rows.slice(0, cap);
  return h('div', { class: 'table-wrap' },
    h('table', { class: 'result' },
      h('thead', null, h('tr', null, result.columns.map((c) => h('th', null, c)))),
      h('tbody', null, shown.map((row) => h('tr', null, row.map((v) => h('td', null, fmt(v))))))),
    result.rows.length > cap
      ? h('p', { class: 'muted small' }, `Showing the first ${cap} of ${result.rows.length.toLocaleString('en-US')} rows.`)
      : h('p', { class: 'muted small' }, `${result.rows.length} row${result.rows.length === 1 ? '' : 's'}.`));
}
