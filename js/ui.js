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
  ghosted: { label: 'Closed – unpaid', cls: 'st-ghosted' }, // after the draw: never paid / never came back
  no_show: { label: 'No-show', cls: 'st-ghosted' }, // before the draw: never came for the visit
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
export const EASE_OUT = 'cubic-bezier(.23, 1, .32, 1)';
export const EASE_DRAWER = 'cubic-bezier(.32, .72, 0, 1)'; // iOS sheet curve
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How far el sits along its own width (x) or height (y) right now, mid-animation included: 0 = in place. */
export const offsetShare = (el, axis = 'y') => {
  const t = getComputedStyle(el).transform; if (!t || t === 'none') return 0;
  const m = new DOMMatrix(t); const size = axis === 'x' ? el.offsetWidth : el.offsetHeight;
  return size ? Math.min(1, Math.max(0, (axis === 'x' ? m.m41 : m.m42) / size)) : 0;
};
/** Animate el to `to` starting from where it is on screen now, even halfway through another animation,
 *  so any open/close can be reversed mid-way without a jump. */
export function moveFrom(el, to, { duration, easing = EASE_OUT } = {}) {
  const cs = getComputedStyle(el), from = {};
  for (const k of Object.keys(to)) from[k] = cs[k]; // read before cancelling: these are the live values
  el.getAnimations().forEach((a) => a.cancel());
  return el.animate([from, to], { duration, easing, fill: 'forwards' });
}

const openModals = new Set();
/** Close every open dialog (the router calls this on navigation). */
export const closeAllModals = () => [...openModals].forEach((close) => close({ instant: true })); // the page is changing: no exit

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
    <div class="sheet-handle" aria-hidden="true"></div>
    <button class="modal-x" aria-label="Close" data-close>&times;</button><div class="modal-body"></div></div>`;
  render(wrap.querySelector('.modal-body'), content);
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  // Leaves the way it came (the phone sheet slides back down, the desktop dialog shrinks back), then is removed.
  // It stops taking input at once, so closing never blocks the next action.
  const close = ({ instant = false } = {}) => {
    if (!openModals.delete(close)) return; // already closed
    if (instant) wrap.remove();
    else {
      wrap.classList.add('closing'); wrap.inert = true; // clicks go to the page at once
      const sheet = wrap.querySelector('.modal'), phone = matchMedia('(max-width: 639px)').matches;
      const ms = Math.max(120, Math.round(200 * (1 - (phone ? offsetShare(sheet) : 0)))); // less way to go, less time
      moveFrom(sheet, reducedMotion() ? { opacity: 0 } : phone ? { transform: 'translateY(100%)' } : { transform: 'scale(.96)', opacity: 0 }, { duration: ms });
      const gone = () => wrap.remove();
      moveFrom(wrap, { opacity: 0 }, { duration: ms }).finished.then(gone, gone);
      setTimeout(gone, ms + 150); // a tab in the background may never finish the fade; the dialog still goes
    }
    if (!$('.modal-backdrop:not(.closing)')) document.body.classList.remove('no-scroll');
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
  // ...unless the person (or a keyboard user) has already moved into a field: never pull focus back
  setTimeout(() => { if (!dialog.contains(document.activeElement) || document.activeElement === dialog) (first || dialog).focus({ preventScroll: true }); }, 30);
  sheetDrag(wrap, dialog, () => close({ instant: true }));
  return { el: wrap, close };
}

// ---------- swipe a phone sheet down to close ----------
// Apple-style: the sheet follows the finger 1:1 from where it was grabbed, resists being pulled up
// (rubber band), and on release projects the flick's momentum to decide close or stay. The release
// keeps the finger's speed, so there's no seam between dragging and animating.
const SHEET_EASE = EASE_DRAWER;
const rubberband = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));
const project = (v, d = 0.99) => ((v / 1000) * d) / (1 - d); // px/s → px the flick would still travel (0.99: snappier than scrolling)

function sheetDrag(wrap, sheet, dismiss) {
  const handle = sheet.querySelector('.sheet-handle');
  if (!handle || !window.PointerEvent) return;
  let start = null, history = [], y = 0;
  const set = (v) => {
    y = v;
    sheet.style.transform = `translate3d(0, ${v}px, 0)`;
    wrap.style.backgroundColor = `rgba(0, 0, 0, ${0.32 * Math.max(0, 1 - Math.max(0, v) / sheet.offsetHeight)})`;
  };
  // grab the top strip (handle + title), anywhere that isn't a control
  sheet.addEventListener('pointerdown', (e) => {
    if (start) return; // one finger drives the sheet: a second one mustn't make it jump
    if (e.pointerType === 'mouse' || !matchMedia('(max-width: 639px)').matches) return;
    if (!handle.contains(e.target) && !(e.clientY - sheet.getBoundingClientRect().top < 56 && !e.target.closest('button, a, input, select, textarea, label'))) return;
    start = { y: e.clientY, from: y, id: e.pointerId }; history = [{ y: e.clientY, t: e.timeStamp }];
    try { sheet.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    sheet.style.transition = 'none'; wrap.style.transition = 'none';
    sheet.style.animation = 'none'; // a sheet still sliding in can be caught mid-way
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!start || e.pointerId !== start.id) return;
    const dy = start.from + e.clientY - start.y;
    set(dy >= 0 ? dy : rubberband(dy, sheet.offsetHeight));
    history.push({ y: e.clientY, t: e.timeStamp });
    while (history.length > 2 && e.timeStamp - history[0].t > 100) history.shift();
  });
  const end = (e) => {
    if (!start || e.pointerId !== start.id) return;
    start = null;
    const first = history[0], last = history[history.length - 1];
    const v = last && last.t > first.t ? ((last.y - first.y) / (last.t - first.t)) * 1000 : 0; // px/s
    const h = sheet.offsetHeight;
    const close = e.type !== 'pointercancel' && (y + project(v) > h * 0.5 || v > 900);
    const target = close ? h : 0;
    const speed = Math.max(Math.abs(v), 600); // carry the finger's speed into the animation
    const ms = Math.round(Math.min(420, Math.max(180, (Math.abs(target - y) / speed) * 1000)));
    sheet.style.transition = `transform ${ms}ms ${SHEET_EASE}`;
    wrap.style.transition = `background-color ${ms}ms ${SHEET_EASE}`;
    set(target);
    if (close) setTimeout(dismiss, ms);
  };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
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

/** A state change that should read as one thing changing (Add → Added, the dock's cart line): a short blur crossfade.
 *  Web Animations, so a second change mid-way simply restarts from what is on screen. Reduced motion: opacity only. */
export function swapFx(el, { blur = true, duration = 200 } = {}) {
  if (!el?.animate) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches || !blur;
  el.animate(still ? [{ opacity: 0.35 }, { opacity: 1 }] : [{ opacity: 0.3, filter: 'blur(3px)' }, { opacity: 1, filter: 'blur(0)' }],
    { duration, easing: 'cubic-bezier(.23, 1, .32, 1)' });
}

/**
 * Re-render a list without the rows teleporting: rows that stay slide from where they were to
 * where they are now (FLIP, 240ms ease-out), so a removed row's neighbours close the gap.
 * Under reduced motion they simply move.
 */
export function flipList(container, sel, key, change) {
  const before = new Map([...container.querySelectorAll(sel)].map((el) => [key(el), el.getBoundingClientRect().top]));
  change();
  if (!before.size || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  container.querySelectorAll(sel).forEach((el) => {
    const was = before.get(key(el)); if (was == null || !el.animate) return;
    const dy = was - el.getBoundingClientRect().top;
    if (Math.abs(dy) > 1) el.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], { duration: 240, easing: 'cubic-bezier(.23, 1, .32, 1)' });
  });
}

/** Show or hide a block that depends on a choice (more fields, a date range): it fades in only
 *  when it newly appears, never on the first draw or when it was already showing. */
export function reveal(el, show) {
  if (!el) return;
  const was = el.hidden;
  el.hidden = !show;
  if (show && was) enterFx(el);
}

/** Something that just appeared because of a choice (more fields, a preview): 180ms fade with a 4px drop; fade only under reduced motion. */
export function enterFx(el) {
  if (!el?.animate) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.animate(still ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: '0 -4px' }, { opacity: 1, translate: '0 0' }], { duration: 180, easing: 'cubic-bezier(.23, 1, .32, 1)' });
}

/** A button while its request runs: the label crossfades to `text` (as Add → Added does on the home page)
 *  and the button keeps its width, so nothing beside it moves. Off: the original label comes back. */
export function busy(btn, on = true, text = 'Please wait…') {
  if (!btn) return;
  if (on) {
    const cur = btn.querySelector(':scope > .busy-label');
    if (cur && btn.dataset.txt) { if (cur.textContent !== text) { cur.textContent = text; swapFx(cur, { duration: 160 }); } return; } // next step, same button
    btn.dataset.txt = btn.innerHTML;
    if (btn.offsetWidth) btn.style.minWidth = `${btn.offsetWidth}px`;
    btn.disabled = true;
    const label = document.createElement('span'); label.className = 'busy-label'; label.textContent = text;
    btn.replaceChildren(label); swapFx(label, { duration: 160 });
  } else {
    btn.disabled = false; btn.style.minWidth = '';
    if (btn.dataset.txt) { btn.innerHTML = btn.dataset.txt; delete btn.dataset.txt; }
  }
}

export const emptyState = (msg, action = '') => html`<div class="empty">${msg}${action ? html`<div>${action}</div>` : ''}</div>`;

export function debounce(fn, ms = 200) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

const csvCell = (v) => {
  if (typeof v === 'number') return String(v);
  const s = String(v ?? '');
  // no spreadsheet formulas (a leading tab or carriage return also starts one in Excel); a bare CR breaks the row
  return /^[=+\-@\t\r]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
/** Download rows (first row = headings) as a CSV file that Excel opens with ₹ and Bengali names intact. */
export function downloadCsv(filename, rows) {
  const blob = new Blob(['\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/**
 * Shows that a control which saves on its own is saving: "Saving…" beside it (the control waits meanwhile),
 * then "✓ Saved" or "Not saved" for a moment. Returns { ok(text), fail(text), say(text) }.
 */
/** Dims the row (list item, table row, card) an icon button belongs to while its change is saved. */
export function rowSaving(el, on = true) {
  const row = el.closest('[data-stop], tr, li, .list-row, .card') || el;
  row.classList.toggle('is-saving', on);
  if (on) row.setAttribute('aria-busy', 'true'); else row.removeAttribute('aria-busy');
}

export function saving(el, label = 'Saving…') {
  const host = el.closest('.switch') || el;
  const onField = el.matches('select.input, input.input');
  let tag = host.nextElementSibling?.classList.contains('save-state') ? host.nextElementSibling : null;
  if (!tag) {
    tag = document.createElement('span'); tag.className = `save-state${onField ? ' on-field' : ''}`; tag.setAttribute('role', 'status');
    if (onField && getComputedStyle(host.parentElement).position === 'static') host.parentElement.style.position = 'relative';
    host.after(tag);
  }
  if (onField) tag.style.top = `${el.offsetTop + el.offsetHeight / 2}px`; // the middle of the field, whatever sits above it
  clearTimeout(tag._t);
  tag.dataset.state = 'busy'; tag.textContent = label;
  el.disabled = true; el.setAttribute('aria-busy', 'true');
  const end = (state, text) => {
    el.disabled = false; el.removeAttribute('aria-busy');
    tag.dataset.state = state; tag.textContent = text;
    tag._t = setTimeout(() => { tag.textContent = ''; delete tag.dataset.state; }, state === 'ok' ? 1800 : 4000);
  };
  return { ok: (t = '✓ Saved') => end('ok', t), fail: (t = 'Not saved') => end('error', t), say: (t) => { tag.textContent = t; } };
}
