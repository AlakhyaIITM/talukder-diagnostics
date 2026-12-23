// Small UI toolkit: safe HTML templating, formatting, toasts, modals.

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }

export const raw = (s) => new Raw(String(s ?? ''));

export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function fmtVal(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Raw) return v.s;
  if (Array.isArray(v)) return v.map(fmtVal).join('');
  return esc(v);
}

/** Tagged template: interpolations are HTML-escaped unless wrapped in raw()/html``. */
export function html(strings, ...vals) {
  let out = '';
  strings.forEach((s, i) => { out += s; if (i < vals.length) out += fmtVal(vals[i]); });
  return new Raw(out);
}

// Arrays (e.g. list.map(html`…`)) are joined without the commas String() would add.
export const render = (el, tpl) => { el.innerHTML = tpl instanceof Raw ? tpl.s : Array.isArray(tpl) ? fmtVal(tpl) : String(tpl); };

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- formatting ----------
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
export const money = (n) => inr.format(Math.round((Number(n) || 0) * 100) / 100);

export const todayISO = () => toISODate(new Date());
export function toISODate(d) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}
export function fmtDate(d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!d) return '';
  const dt = typeof d === 'string' && d.length === 10 ? new Date(d + 'T00:00:00') : new Date(d);
  return dt.toLocaleDateString('en-IN', opts);
}
export function fmtDateTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}
export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return toISODate(d);
}

export function normalizePhone(p) {
  const digits = String(p || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}
export const validPhone = (p) => /^[6-9]\d{9}$/.test(normalizePhone(p));
/** The lab's phone numbers (main first, then the optional second one), without repeats. */
export const phonesOf = (s = {}) => [...new Set([s.phone, s.phone2].map(normalizePhone).filter((p) => p.length === 10))];
/** "+91 76027 96041" */
export const fmtPhone = (p) => { const d = normalizePhone(p); return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : d; };

export function waLink(phone, text) {
  const num = String(phone || '').replace(/\D/g, '');
  const full = num.length === 10 ? '91' + num : num;
  return `https://wa.me/${full}?text=${encodeURIComponent(text || '')}`;
}

export const STATUS = {
  pending: { label: 'Booked', cls: 'st-pending' },
  confirmed: { label: 'Confirmed', cls: 'st-confirmed' },
  sample_collected: { label: 'Sample collected', cls: 'st-collected' },
  completed: { label: 'Completed', cls: 'st-completed' },
  cancelled: { label: 'Cancelled', cls: 'st-cancelled' },
  ghosted: { label: 'Closed – unpaid', cls: 'st-ghosted' }, // customer ghosted: never paid / never came back
};
export const statusBadge = (s) => html`<span class="badge ${STATUS[s]?.cls || ''}">${STATUS[s]?.label || s}</span>`;

// ---------- toast ----------
export function toast(msg, type = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.textContent = msg;
  // keep at most two on screen: the oldest fades out (instead of vanishing) as the newest arrives
  const live = [...box.children].filter((x) => !x.classList.contains('out'));
  for (const old of live.slice(0, Math.max(0, live.length - 1))) { old.classList.add('out'); setTimeout(() => old.remove(), 400); }
  box.appendChild(t);
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3700);
}

// ---------- modal ----------
/** Opens a modal. Returns {el, close}. onClose fires when dismissed. */
const isTouch = () => window.matchMedia('(pointer: coarse)').matches;

const openModals = new Set();
/** Close every open dialog (the router calls this on navigation). */
export const closeAllModals = () => [...openModals].forEach((close) => close());

/** Keep Tab / Shift+Tab inside `box` (dialogs, the phone menu). */
export function trapTab(e, box) {
  const els = [...box.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter((el) => !el.disabled && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  if (!els.length) return;
  const first = els[0], last = els[els.length - 1], cur = document.activeElement;
  if (e.shiftKey && (cur === first || !box.contains(cur) || cur === box.querySelector('.modal'))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (cur === last || !box.contains(cur))) { e.preventDefault(); first.focus(); }
}

export function modal(content, { wide = false, onClose } = {}) {
  const opener = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `<div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true">
    <button class="modal-x" aria-label="Close" data-close>&times;</button><div class="modal-body"></div></div>`;
  render(wrap.querySelector('.modal-body'), content);
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  const close = () => {
    if (!openModals.delete(close)) return; // already closed
    wrap.remove();
    if (!$('.modal-backdrop')) document.body.classList.remove('no-scroll');
    document.removeEventListener('keydown', onKey);
    if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus({ preventScroll: true });
    onClose && onClose();
  };
  openModals.add(close);
  const onKey = (e) => {
    if (wrap !== [...document.querySelectorAll('.modal-backdrop')].pop()) return; // only the dialog on top
    if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') trapTab(e, wrap);
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) close();
  });
  // focus the first field on desktop; on phones don't pop the keyboard — focus the dialog instead
  const first = !isTouch() && wrap.querySelector('input,select,textarea');
  const dialog = wrap.querySelector('.modal');
  dialog.tabIndex = -1;
  const heading = dialog.querySelector('h1, h2, h3');
  if (heading) { heading.id ||= `dlg-${Date.now().toString(36)}`; dialog.setAttribute('aria-labelledby', heading.id); }
  setTimeout(() => (first || dialog).focus({ preventScroll: true }), 30);
  return { el: wrap, close };
}

export function confirmBox(message, { okText = 'Yes', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal(html`<p class="confirm-msg">${message}</p>
      <div class="row-end"><button class="btn btn-ghost" data-close>Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${okText}</button></div>`,
      { onClose: () => { if (!done) resolve(false); } });
    m.el.querySelector('[data-ok]').addEventListener('click', () => { done = true; m.close(); resolve(true); });
  });
}

/** Read a <form> into a plain object. Checkboxes -> boolean, number inputs -> number. */
export function formData(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || el.disabled) continue;
    if (el.type === 'checkbox') {
      if (el.dataset.multi !== undefined) { (o[el.name] ||= []); if (el.checked) o[el.name].push(el.value); }
      else o[el.name] = el.checked;
    } else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else if (el.type === 'number') o[el.name] = el.value === '' ? null : Number(el.value);
    else if (el.type === 'file') o[el.name] = el.files[0] || null;
    else o[el.name] = el.value.trim();
  }
  return o;
}

export function busy(btn, on = true, text = 'Please wait…') {
  if (!btn) return;
  if (on) { btn.dataset.txt = btn.innerHTML; btn.disabled = true; btn.textContent = text; }
  else { btn.disabled = false; if (btn.dataset.txt) btn.innerHTML = btn.dataset.txt; }
}

export const emptyState = (msg, action = '') => html`<div class="empty">${msg}${action ? html`<div>${action}</div>` : ''}</div>`;

export function debounce(fn, ms = 200) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

const csvCell = (v) => {
  if (typeof v === 'number') return String(v);
  const s = String(v ?? '');
  return /^[=+\-@]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; // no spreadsheet formulas
};
/** Download rows (first row = headings) as a CSV file that Excel opens with ₹ and Bengali names intact. */
export function downloadCsv(filename, rows) {
  const blob = new Blob(['\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
