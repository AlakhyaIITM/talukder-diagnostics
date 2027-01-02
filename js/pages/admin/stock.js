// Admin → Money → Stock: tubes, containers, needles and rapid kits at each lab.
// Buying stock adds it here and records a Materials expense; the costs window after each report
// takes off what the booking used; a correction fixes a count. Items at or below their mark are flagged.
//   #/admin/stock?lab=falakata
import { html, render, $, money, fmtDate, toast, busy, modal, formData, confirmBox, todayISO, flipList } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { store } from '../../store.js';
import { labsOf } from '../../labs.js';
import { PAYMENT_MODES } from '../../invoice.js';
import { KINDS, USE_KEYS, stockTable, lowStock, uncountedLabs } from '../../inventory.js';
import { shell } from './shared.js';

const REASON = { purchase: 'Bought', used: 'Used', adjust: 'Correction' };

export default async function stockPage(root, { query }) {
  setTitle('Stock · Admin');
  const labs = labsOf(store.settings);
  let data = await api.listStock();
  const f = { lab: labs.some((l) => l.id === query.get('lab')) ? query.get('lab') : '' };
  const shown = () => (f.lab ? labs.filter((l) => l.id === f.lab) : labs);

  render(root, shell('stock', 'Stock', html`
    <div class="filter-bar card card-pad">
      <div class="segmented" role="tablist" aria-label="Lab">
        <button role="tab" data-lab="" aria-selected="${!f.lab}">Both labs</button>
        ${labs.map((l) => html`<button role="tab" data-lab="${l.id}" aria-selected="${f.lab === l.id}">${l.name}</button>`)}</div>
    </div>
    <div id="st-low"></div>
    <div id="st-list"></div>
    <h2 class="stock-sub">Recent changes</h2>
    <div id="st-moves"></div>`,
  html`<button class="btn btn-ghost btn-sm" data-item>${icon('plus')} Add item</button>
    <button class="btn btn-primary btn-sm" data-buy>${icon('box')} Buy stock</button>`));

  const nameOf = (id) => data.items.find((i) => i.id === id)?.name || 'Removed item';
  const labOf = (id) => labs.find((l) => l.id === id)?.name || id;

  const draw = () => {
    const ls = shown();
    const table = stockTable(data.items, data.moves, ls, { all: true });
    const low = lowStock(data.items, data.moves, ls);
    const fresh = data.items.length ? uncountedLabs(data.moves, ls) : [];
    render($('#st-low', root), html`${fresh.length ? html`<div class="notice" role="note">${icon('box')}<div><b>Stock not entered yet${ls.length > 1 ? ` at ${fresh.map((l) => l.name).join(' and ')}` : ''}.</b>
        Count what’s on the shelf and enter it with “Buy stock” (or “Correct” on a row). Low-stock reminders start after that.</div></div>` : ''}
      ${low.length ? html`<div class="notice notice-warn" role="note">${icon('box')}<div><b>Running low:</b> ${low.map((x) => `${x.item.name} at ${labOf(x.lab)} (${x.left} left)`).join(' · ')}
      <div><button class="btn btn-sm btn-outline" data-buy-low>Buy what's low</button></div></div></div>` : ''}`);
    render($('#st-list', root), data.items.length ? html`${KINDS.map(([k, t]) => {
      const rows = table.filter((r) => r.item.kind === k);
      return html`<section class="stock-kind" aria-labelledby="st-h-${k}">
        <div class="stock-kind-head"><h2 id="st-h-${k}">${t} <span class="muted small">${rows.length}</span></h2>
          <button class="btn btn-ghost btn-sm" data-item="${k}" aria-label="Add to ${t}">${icon('plus')} Add</button></div>
        ${rows.length ? html`<div class="table-wrap"><table class="table admin-table stock-table stat-rows" id="st-${k}"><caption class="sr-only">${t}</caption>
        <thead><tr><th>Item</th>${ls.map((l) => html`<th class="num">${l.name}</th>`)}<th class="num">Remind at</th><th>Shown</th><th><span class="sr-only">Actions</span></th></tr></thead>
        <tbody>${rows.map((r) => html`<tr data-stock="${r.item.id}" class="${r.item.active === false ? 'is-hidden' : ''}">
          <td data-label="Item"><b>${r.item.name}</b>${r.item.active === false ? html`<span class="sub">Hidden · not offered after reports or when buying</span>` : ''}</td>
          ${ls.map((l) => html`<td data-label="${l.name}" class="num"><b>${r.byLab[l.id]}</b> <span class="muted small">${r.item.unit}</span>${r.low.includes(l.id) ? html` <span class="badge st-pending">Low</span>` : ''}</td>`)}
          <td data-label="Remind at" class="num">${Number(r.item.low_at) ? r.item.low_at : html`<span class="muted">—</span>`}</td>
          <td data-label="Shown"><label class="switch"><input type="checkbox" data-show="${r.item.id}" ${r.item.active !== false ? 'checked' : ''} aria-label="Shown: ${r.item.name}"><span></span></label></td>
          <td class="row-actions c-split"><button class="btn btn-ghost btn-sm" data-adjust="${r.item.id}">Correct</button>
            <button class="icon-btn" data-edit="${r.item.id}" aria-label="Edit ${r.item.name}">${icon('edit')}</button>
            <button class="icon-btn" data-del-item="${r.item.id}" aria-label="Delete ${r.item.name}">${icon('trash')}</button></td></tr>`)}</tbody></table></div>`
        : html`<p class="muted small stock-none">Nothing here yet.</p>`}</section>`;
    })}`
    : html`<div class="empty card card-pad"><div class="empty-icon">${icon('box')}</div><h2>No stock items yet</h2><p>Add the tubes, containers and kits the lab uses.</p><button class="btn btn-primary" data-item>${icon('plus')} Add item</button></div>`);
    const recent = data.moves.filter((m) => !f.lab || m.lab_id === f.lab).slice(0, 30);
    render($('#st-moves', root), recent.length ? html`<ul class="move-list" id="st-move-list">${recent.map((m) => html`<li data-move="${m.id}">
        <span class="move-day">${fmtDate(m.moved_on)}</span>
        <span class="move-what"><b>${nameOf(m.item_id)}</b><span class="muted small">${REASON[m.reason]} · ${labOf(m.lab_id)}${m.note ? ` · ${m.note}` : ''}</span></span>
        <span class="num move-qty ${m.qty < 0 ? 'out' : 'in'}">${m.qty > 0 ? '+' : '−'}${Math.abs(m.qty)}</span>
        ${m.reason === 'adjust' ? html`<button class="icon-btn" data-del-move="${m.id}" aria-label="Undo this correction">${icon('trash')}</button>` : html`<span></span>`}</li>`)}</ul>`
      : html`<p class="muted small">Nothing yet.</p>`);
    root.querySelectorAll('[data-lab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.lab === f.lab)));
    history.replaceState(null, '', `#/admin/stock${f.lab ? `?lab=${f.lab}` : ''}`);
  };
  draw();

  // after a change, rows that stay slide to their new place (a deleted item's neighbours close the gap)
  const refresh = async () => { data = await api.listStock(); flipList(root, 'tr[data-stock], #st-move-list li', (el) => el.dataset.stock || el.dataset.move, draw); };
  root.addEventListener('change', async (e) => {
    const sw = e.target.closest('[data-show]'); if (!sw) return;
    const it = data.items.find((i) => i.id === sw.dataset.show);
    sw.disabled = true;
    try { await api.saveStockItem({ ...it, active: sw.checked }); toast(sw.checked ? `${it.name} shown` : `${it.name} hidden`); await refresh(); $(`[data-show="${it.id}"]`, root)?.focus(); }
    catch (ex) { sw.checked = !sw.checked; sw.disabled = false; toast(ex.message, 'error'); }
  });
  root.addEventListener('click', async (e) => {
    const lab = e.target.closest('[data-lab]'); if (lab) { f.lab = lab.dataset.lab; draw(); return; }
    if (e.target.closest('[data-buy]')) { if (await buyDialog(data, labs, f.lab || labs[0]?.id)) await refresh(); return; }
    if (e.target.closest('[data-buy-low]')) {
      const low = lowStock(data.items, data.moves, shown());
      const at = f.lab || low[0]?.lab;
      if (await buyDialog(data, labs, at, low.filter((x) => x.lab === at).map((x) => x.item.id))) await refresh();
      return;
    }
    const add = e.target.closest('[data-item]'); if (add) { if (await itemDialog(add.dataset.item ? { kind: add.dataset.item } : {})) await refresh(); return; }
    const del = e.target.closest('[data-del-item]');
    if (del) {
      const it = data.items.find((i) => i.id === del.dataset.delItem);
      const n = data.moves.filter((m) => m.item_id === it.id).length;
      const msg = n ? `Delete ${it.name}? Its ${n} stock record${n === 1 ? '' : 's'} (bought, used, corrected) go with it. Money already spent stays in Expenses. To keep the history, switch it off under Shown instead.`
        : `Delete ${it.name}?`;
      if (!(await confirmBox(msg, { okText: 'Delete', danger: true }))) return;
      try { await api.deleteStockItem(it.id); toast(`${it.name} deleted`); await refresh(); } catch (ex) { toast(ex.message, 'error'); }
      return;
    }
    const ed = e.target.closest('[data-edit]'); if (ed) { if (await itemDialog(data.items.find((i) => i.id === ed.dataset.edit))) await refresh(); return; }
    const adj = e.target.closest('[data-adjust]'); if (adj) { if (await adjustDialog(data.items.find((i) => i.id === adj.dataset.adjust), labs, f.lab || labs[0]?.id)) await refresh(); return; }
    const dm = e.target.closest('[data-del-move]');
    if (dm) {
      const mv = data.moves.find((m) => m.id === dm.dataset.delMove);
      if (!(await confirmBox(`Undo the correction of ${mv.qty > 0 ? '+' : '−'}${Math.abs(mv.qty)} ${nameOf(mv.item_id)} at ${labOf(mv.lab_id)}?`, { okText: 'Undo', danger: true }))) return;
      try { await api.deleteStockMove(mv.id); toast('Correction undone'); await refresh(); } catch (ex) { toast(ex.message, 'error'); }
    }
  });
}

/** Buying stock for one lab: several items, one bill. The bill goes to Expenses as Materials. */
function buyDialog(data, labs, labId, preset = []) {
  const items = data.items.filter((i) => i.active !== false);
  const line = (id = '') => html`<li class="buy-line">
      <select class="input" name="item" aria-label="Item"><option value="">Choose an item…</option>${items.map((i) => html`<option value="${i.id}" ${i.id === id ? 'selected' : ''}>${i.name}</option>`)}</select>
      <input class="input" name="qty" aria-label="How many" type="number" inputmode="numeric" min="1" step="1" placeholder="How many">
      <button type="button" class="icon-btn" data-rm aria-label="Remove this line">${icon('x')}</button></li>`;
  return new Promise((resolve) => {
    let saved = false;
    const m = modal(html`<h2>Buy stock</h2>
      <form id="buy-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="buy-lab">For which lab</label><select id="buy-lab" name="lab_id" class="input">${labs.map((l) => html`<option value="${l.id}" ${l.id === labId ? 'selected' : ''}>${l.name}</option>`)}</select></div>
        <fieldset class="field"><legend class="label">What you bought</legend>
          <ul class="buy-lines" id="buy-lines">${(preset.length ? preset : ['']).map(line)}</ul>
          <button type="button" class="link-btn small" data-more>${icon('plus')} Another item</button></fieldset>
        <div class="field-row">
          <div class="field"><label for="buy-cost">Total paid (₹)</label><input id="buy-cost" name="cost" type="number" inputmode="decimal" min="0" step="any" placeholder="0"></div>
          <div class="field"><label for="buy-date">Date</label><input id="buy-date" name="spent_on" type="date" max="${todayISO()}" value="${todayISO()}"></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="buy-mode">Paid by</label><select id="buy-mode" name="mode">${[...PAYMENT_MODES, 'Cheque'].map((p) => html`<option>${p}</option>`)}</select></div>
          <div class="field"><label for="buy-note">Supplier or note <span class="muted small">(optional)</span></label><input id="buy-note" name="note" maxlength="200" autocomplete="off"></div>
        </div>
        <p class="small muted" style="margin:0">The amount goes to Expenses as Materials, so your profit counts it.</p>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('check')} Add to stock</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#buy-form');
    const err = form.querySelector('.form-error');
    const list = form.querySelector('#buy-lines');
    form.querySelector('#buy-lines input')?.focus();
    form.addEventListener('click', (e) => {
      if (e.target.closest('[data-more]')) { const t = document.createElement('ul'); t.innerHTML = String(line()); list.append(t.firstElementChild); list.lastElementChild.querySelector('select').focus(); return; }
      const rm = e.target.closest('[data-rm]'); if (rm && list.children.length > 1) rm.closest('li').remove();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const d = formData(form);
      const bad = (msg, el) => { err.textContent = msg; err.hidden = false; el?.focus(); };
      const lines = [...list.children].map((li) => ({ item_id: li.querySelector('select').value, qty: Number(li.querySelector('input').value), el: li }));
      const filled = lines.filter((l) => l.item_id || l.qty);
      const wrong = filled.find((l) => !l.item_id || !(Number.isInteger(l.qty) && l.qty > 0));
      if (wrong) return bad(wrong.item_id ? 'Enter how many you bought (a whole number).' : 'Choose the item.', wrong.el.querySelector(wrong.item_id ? 'input' : 'select'));
      if (!filled.length) return bad('Choose what you bought and how many.', list.querySelector('select'));
      const cost = Number(d.cost || 0);
      if (!(cost >= 0)) return bad('Enter the total paid.', form.elements.cost);
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        await api.restock({ lab_id: d.lab_id, lines: filled.map(({ item_id, qty }) => ({ item_id, qty })), cost, spent_on: d.spent_on || todayISO(), mode: d.mode, note: d.note });
        saved = true; toast(cost > 0 ? `Stock added · ${money(cost)} in Expenses` : 'Stock added'); m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}

/** Fix a count: broken, expired, used without a booking, or counted and found different. */
function adjustDialog(item, labs, labId) {
  return new Promise((resolve) => {
    let saved = false;
    const m = modal(html`<h2>Correct the count</h2>
      <p class="muted small" style="margin-top:-6px">${item.name}</p>
      <form id="adjust-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="adj-lab">Lab</label><select id="adj-lab" name="lab_id" class="input">${labs.map((l) => html`<option value="${l.id}" ${l.id === labId ? 'selected' : ''}>${l.name}</option>`)}</select></div>
        <fieldset class="field"><legend class="label">Change</legend>
          <div class="chips" role="radiogroup" aria-label="Change"><label class="chip pay-chip active"><input type="radio" class="sr-only" name="dir" value="-1" checked>Take away</label>
            <label class="chip pay-chip"><input type="radio" class="sr-only" name="dir" value="1">Add</label></div></fieldset>
        <div class="field-row">
          <div class="field"><label for="adj-qty">How many (${item.unit})</label><input id="adj-qty" name="qty" type="number" inputmode="numeric" min="1" step="1" required></div>
          <div class="field"><label for="adj-note">Why</label><input id="adj-note" name="note" maxlength="200" autocomplete="off" placeholder="e.g. Broken, expired, counted"></div>
        </div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#adjust-form');
    const err = form.querySelector('.form-error');
    form.addEventListener('change', (e) => { if (e.target.name === 'dir') form.querySelectorAll('.pay-chip').forEach((c) => c.classList.toggle('active', c.querySelector('input').checked)); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const d = formData(form);
      const n = Number(d.qty);
      if (!(Number.isInteger(n) && n > 0)) { err.textContent = 'Enter how many (a whole number).'; err.hidden = false; form.elements.qty.focus(); return; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try { await api.addStockMove({ item_id: item.id, lab_id: d.lab_id, qty: n * Number(d.dir), note: d.note }); saved = true; toast('Count corrected'); m.close(); }
      catch (ex) { busy(btn, false); err.textContent = ex.message; err.hidden = false; }
    });
  });
}

/** Add or edit a stock item. */
function itemDialog(x = {}) {
  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>${x.id ? 'Edit item' : 'Add a stock item'}</h2>
      <form id="item-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="it-name">Name</label><input id="it-name" name="name" maxlength="80" required autocomplete="off" value="${x.name || ''}" placeholder="e.g. EDTA tube (lavender cap)"></div>
        <div class="field-row">
          <div class="field"><label for="it-kind">Kind</label><select id="it-kind" name="kind">${KINDS.map(([k, t]) => html`<option value="${k}" ${k === (x.kind || 'tube') ? 'selected' : ''}>${t}</option>`)}</select></div>
          <div class="field"><label for="it-unit">Counted in</label><input id="it-unit" name="unit" maxlength="20" value="${x.unit || 'pcs'}" placeholder="pcs, pairs, tests"></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="it-low">Remind me at</label><input id="it-low" name="low_at" type="number" inputmode="numeric" min="0" step="1" value="${x.low_at ?? 0}">
            <p class="small muted">A reminder shows when a lab has this many or fewer. 0 = no reminder.</p></div>
          <div class="field"><label for="it-use">Suggest after each report as</label><select id="it-use" name="use_key">${USE_KEYS.map(([k, t]) => html`<option value="${k}" ${k === (x.use_key || '') ? 'selected' : ''}>${t}</option>`)}</select></div>
        </div>
                <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('check')} Save</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#item-form');
    const err = form.querySelector('.form-error');
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const d = formData(form);
      if (!d.name?.trim()) { err.textContent = 'Enter the name.'; err.hidden = false; form.elements.name.focus(); return; }
      const low = Number(d.low_at || 0);
      if (!(Number.isInteger(low) && low >= 0)) { err.textContent = 'The reminder level must be a whole number.'; err.hidden = false; form.elements.low_at.focus(); return; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = await api.saveStockItem({ ...(x.id ? { id: x.id, sort: x.sort, for_tests: x.for_tests } : {}), name: d.name, kind: d.kind, unit: d.unit, low_at: low, use_key: d.use_key, active: x.id ? x.active !== false : true });
        toast(x.id ? 'Item saved' : 'Item added'); m.close();
      } catch (ex) { busy(btn, false); err.textContent = ex.message; err.hidden = false; }
    });
  });
}
