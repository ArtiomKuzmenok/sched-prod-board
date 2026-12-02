import { fetchIncidents, ack } from './api.js';

const list = document.querySelector('[data-testid="incident-list"]');
const loader = document.querySelector('[data-testid="loader"]');
const empty = document.querySelector('[data-testid="empty"]');
const status = document.getElementById('status');

const REFRESH_MS = 2000;
const known = new Map(); // shown incidents: id -> incident
const pending = new Map(); // arrived since the list was last brought up to date
const bar = document.querySelector('[data-testid="new-bar"]');
let loaded = false;
const acked = new Set();
const rows = new Map(); // id -> <li>

const locale = (navigator.languages && navigator.languages[0]) || navigator.language || undefined;
const fmt = new Intl.DateTimeFormat(locale, {
  day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function localTime(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : fmt.format(d);
}

function markAcked(li) {
  const btn = li.querySelector('[data-testid="ack"]');
  if (btn) btn.remove();
  if (!li.querySelector('[data-testid="acked"]')) {
    const mark = document.createElement('span');
    mark.dataset.testid = 'acked';
    mark.className = 'acked';
    mark.textContent = '✓ acked';
    li.append(mark);
  }
}

function makeRow(i) {
  const li = document.createElement('li');
  li.dataset.testid = 'incident-row';
  li.dataset.id = i.id;
  li.className = `row ${i.severity}`;
  li.innerHTML = `<span class="id">${esc(i.id)}</span>
    <span class="sev">${esc(i.severity)}</span>
    <span class="what">${esc(i.service)} · ${esc(i.region)} · ${esc(i.summary)}</span>
    <time datetime="${esc(i.openedAt)}">${esc(localTime(i.openedAt))}</time>
    <button type="button" data-testid="ack" class="ackbtn">Ack</button>`;
  li.querySelector('[data-testid="ack"]').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    btn.disabled = true;
    try {
      await ack(i.id);
      acked.add(i.id);
      markAcked(li);
    } catch (e) {
      btn.disabled = false;
      status.textContent = String(e.message || e);
    }
  });
  if (acked.has(i.id)) markAcked(li);
  return li;
}

function render() {
  const sorted = [...known.values()].sort((a, b) => new Date(b.openedAt) - new Date(a.openedAt));
  sorted.forEach((i, idx) => {
    let li = rows.get(i.id);
    if (!li) {
      li = makeRow(i);
      rows.set(i.id, li);
    }
    // place at its sorted position without rebuilding the others
    if (list.children[idx] !== li) list.insertBefore(li, list.children[idx] || null);
  });
  empty.hidden = sorted.length > 0;
}

function updateBar() {
  bar.hidden = pending.size === 0;
  bar.textContent = `${pending.size} new`;
}

bar.addEventListener('click', () => {
  for (const [id, i] of pending) known.set(id, i);
  pending.clear();
  render();
  updateBar();
});

async function tick() {
  try {
    const page = await fetchIncidents();
    for (const i of page.incidents || []) {
      if (known.has(i.id)) continue; // a shown row never changes under the pointer
      if (!loaded) known.set(i.id, i);
      else pending.set(i.id, i);
    }
    loaded = true;
    loader.hidden = true;
    status.textContent = '';
    render();
    updateBar();
  } catch (e) {
    status.textContent = String(e.message || e);
  }
}

await tick();
setInterval(tick, REFRESH_MS);
