// Admin: tests & packages — inline price edit, show/hide, popular, add/edit, delete, bulk % change.
import { html, render, $, money, toast, busy, formData, modal, confirmBox, debounce } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { refreshCatalog, store, notify } from '../../store.js';
import { searchItems } from '../../search.js';
import { setTitle } from '../../nav.js';
import { shell } from './shared.js';

const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'item';
const roundTo = (n, step) => (step ? Math.max(0, Math.round(n / step) * step) : Math.round(n));

export default async function catalogPage(root, { query }) {
  setTitle('Tests & packages · Admin');
  let items = await api.listItems({ includeInactive: true });
  const f = { q: '', type: query.get('type') || 'all', cat: 'all', hidden: true, missing: query.get('missing') === 'tests' };
  const noTests = (i) => i.type === 'package' && !(i.includes || []).length;
  const byId = (id) => items.find((i) => i.id === id);
  const categories = () => [...new Set(items.filter((i) => i.type === 'test').map((i) => i.category).filter(Boolean))].sort();

  render(root, shell('tests', 'Tests & packages', html`
    <div class="filter-bar card card-pad">
      <div class="search-input"><span aria-hidden="true">${icon('search')}</span>
        <input id="ct-q" type="search" placeholder="Search name or code…" aria-label="Search tests" autocomplete="off" spellcheck="false"></div>
      <div class="filter-row">
        <div class="segmented" role="tablist" aria-label="Type">${[['all', 'All'], ['test', 'Tests'], ['package', 'Packages']].map(([k, t]) => html`<button role="tab" data-type="${k}" aria-selected="${f.type === k}">${t}</button>`)}</div>
        <label class="sr-only" for="ct-cat">Category</label>
        <select id="ct-cat" class="input"><option value="all">All categories</option>${categories().map((c) => html`<option>${c}</option>`)}</select>
        <label class="check"><input type="checkbox" id="ct-hidden" checked> Show hidden</label>
      </div>
    </div>
    <div class="notice notice-warn ct-missing" id="ct-missing" hidden></div>
    <p class="muted small result-line" id="ct-count" aria-live="polite"></p>
    <div id="ct-list"></div>`,
  html`<button class="btn btn-ghost btn-sm" data-bulk>${icon('rupee')} Bulk price change</button>
    <button class="btn btn-outline btn-sm" data-new="package">${icon('plus')} Package</button>
    <button class="btn btn-primary btn-sm" data-new="test">${icon('plus')} Test</button>`));

  const visible = () => {
    let list = items.filter((i) => (f.type === 'all' || i.type === f.type) && (f.cat === 'all' || i.category === f.cat) && (f.hidden || i.active) && (!f.missing || noTests(i)));
    if (f.q) list = searchItems(list, f.q, byId);
    return list;
  };

  // 400+ rows at once make a page tens of screens long and slow on a phone: 60 at a time, more on request.
  // Search and the filters still look through everything.
  const PAGE = 60; let limit = PAGE;
  const draw = (keep = false) => {
    if (!keep) limit = PAGE;
    const all = visible(); const list = all.slice(0, limit); const left = all.length - list.length;
    const empties = items.filter((i) => noTests(i) && i.active).length;
    const note = $('#ct-missing', root);
    note.hidden = !f.missing && !empties;
    render(note, f.missing ? html`<p>Showing packages with no tests listed. Edit one to tick the tests it includes; customers then see them on the package card.</p><button class="btn btn-sm btn-ghost" data-missing="off">Show everything</button>`
      : html`<p>${empties} package${empties === 1 ? ' has' : 's have'} no tests listed, so ${empties === 1 ? 'its card looks' : 'their cards look'} empty on the website.</p><button class="btn btn-sm btn-outline" data-missing="on">Show ${empties === 1 ? 'it' : 'them'}</button>`);
    $('#ct-count', root).textContent = `${all.length} item${all.length === 1 ? '' : 's'} · ${all.filter((i) => !i.active).length} hidden${left ? ` · showing ${list.length}` : ''}`;
    root.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-selected', b.dataset.type === f.type));
    render($('#ct-list', root), list.length ? html`<div class="table-wrap"><table class="table admin-table catalog-table">
      <thead><tr><th>Name</th><th class="num">Price (₹)</th><th class="num">MRP (₹)</th><th>Popular</th><th>Bestseller</th><th>Visible</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${list.map((it) => html`<tr class="${it.active ? '' : 'is-hidden'}" data-row="${it.id}">
        <td data-label="Name"><b>${it.name}</b><span class="sub">${it.type === 'package' ? `Package${(it.includes || []).length ? ` · ${it.includes.length} tests` : ' · No tests listed'}` : [it.code, it.category].filter(Boolean).join(' · ')}${it.active ? '' : ' · Hidden'}</span>${it.description ? html`<span class="sub desc">${it.description}</span>` : ''}</td>
        <td data-label="Price" class="num"><input class="input price-input" type="number" inputmode="numeric" min="0" step="1" value="${Number(it.price)}" data-field="price" data-id="${it.id}" aria-label="Price of ${it.name}"></td>
        <td data-label="MRP" class="num"><input class="input price-input" type="number" inputmode="numeric" min="0" step="1" value="${it.mrp ?? ''}" data-field="mrp" data-id="${it.id}" aria-label="MRP of ${it.name}"></td>
        <td data-label="Popular"><label class="switch"><input type="checkbox" data-field="popular" data-id="${it.id}" ${it.popular ? 'checked' : ''} aria-label="Popular: ${it.name}"><span></span></label></td>
        <td data-label="Bestseller"><button type="button" class="best-btn" data-best="${it.id}" aria-pressed="${store.settings.bestseller_id === it.id}" aria-label="Bestseller: ${it.name}">${icon('star')}</button></td>
        <td data-label="Visible"><label class="switch"><input type="checkbox" data-field="active" data-id="${it.id}" ${it.active ? 'checked' : ''} aria-label="Visible on site: ${it.name}"><span></span></label></td>
        <td class="row-actions"><button class="icon-btn" data-edit="${it.id}" aria-label="Edit ${it.name}">${icon('edit')}</button><button class="icon-btn" data-del="${it.id}" aria-label="Delete ${it.name}">${icon('trash')}</button></td>
      </tr>`)}</tbody></table></div>${left ? html`<div class="more-row"><button type="button" class="btn btn-outline" data-more>Show ${Math.min(PAGE, left)} more <span class="muted">· ${left} left</span></button></div>` : ''}`
      : html`<div class="empty card card-pad"><h2>Nothing found</h2><p>Try another search or filter.</p></div>`);
  };
  draw();

  const reload = async () => { items = await api.listItems({ includeInactive: true }); await refreshCatalog(); draw(true); };

  // ---- inline edits ----
  root.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.id === 'ct-cat') { f.cat = el.value; draw(); return; }
    if (el.id === 'ct-hidden') { f.hidden = el.checked; draw(); return; }
    const id = el.dataset.id; const field = el.dataset.field;
    if (!id || !field) return;
    const it = byId(id);
    let val;
    if (el.type === 'checkbox') val = el.checked;
    else {
      val = el.value === '' ? null : Math.round(Number(el.value));
      if (field === 'price' && (val === null || !(val >= 0))) { toast('Price must be ₹0 or more', 'error'); el.value = it.price; return; }
      if (field === 'mrp' && val !== null && !(val >= 0)) { toast('MRP must be ₹0 or more', 'error'); el.value = it.mrp ?? ''; return; }
    }
    try {
      await api.saveItem({ ...it, [field]: val });
      it[field] = val;
      if (field === 'mrp' && val !== null && val < Number(it.price)) toast(`Saved. Note: MRP is lower than the price for ${it.name}`, 'error');
      else toast(field === 'active' ? (val ? `${it.name} is visible` : `${it.name} hidden from the site`) : `${it.name} saved`);
      await refreshCatalog();
      if (field === 'active') draw(true);
    } catch (ex) { toast(ex.message, 'error'); draw(true); }
  });
  root.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('price-input')) e.target.blur(); });
  $('#ct-q', root).addEventListener('input', debounce((e) => { f.q = e.target.value.trim(); draw(); }, 150));

  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-more]')) {
      const first = limit; limit += PAGE; draw(true);
      if (e.detail === 0) root.querySelectorAll('.catalog-table tbody tr')[first]?.querySelector('input')?.focus({ preventScroll: true }); // keyboard users carry on from the new rows (a tap doesn't pop the keyboard up)
      return;
    }
    const ty = t.closest('[data-type]'); if (ty) { f.type = ty.dataset.type; draw(); return; }
    const mi = t.closest('[data-missing]'); if (mi) { f.missing = mi.dataset.missing === 'on'; if (f.missing) f.type = 'package'; draw(); return; }
    const nw = t.closest('[data-new]'); if (nw) return itemForm({ type: nw.dataset.new, active: true });
    const ed = t.closest('[data-edit]'); if (ed) return itemForm(byId(ed.dataset.edit));
    if (t.closest('[data-bulk]')) return bulkForm();
    const best = t.closest('[data-best]');
    if (best) {
      // one bestseller on the whole site, so the label keeps its meaning
      const it = byId(best.dataset.best); const cur = byId(store.settings.bestseller_id);
      const off = cur?.id === it.id;
      const msg = off ? `Remove the Bestseller label from ${it.name}?`
        : cur ? `Only one item can be the bestseller. ${cur.name} has the label now. Move it to ${it.name}?`
          : `Show ${it.name} as the bestseller? Only one item on the site can have this label.`;
      if (!(await confirmBox(msg, { okText: off ? 'Remove label' : 'Make bestseller' }))) return;
      try {
        store.settings = await api.saveSettings({ bestseller_id: off ? null : it.id }); notify();
        toast(off ? `${it.name} is no longer the bestseller` : `${it.name} is now the bestseller`); draw(true);
        root.querySelector(`[data-best="${it.id}"]`)?.focus();
      } catch (ex) { toast(ex.message, 'error'); }
      return;
    }
    const del = t.closest('[data-del]');
    if (del) {
      const it = byId(del.dataset.del);
      const usedIn = items.filter((p) => p.type === 'package' && (p.includes || []).includes(it.id));
      if (usedIn.length) {
        await confirmBox(`${it.name} is part of ${usedIn.map((p) => p.name).join(', ')}. Remove it from ${usedIn.length > 1 ? 'those packages' : 'that package'} first, or hide it instead.`, { okText: 'OK' });
        return;
      }
      if (!(await confirmBox(`Delete ${it.name}? Past bookings keep their details. To stop selling it for now, hide it instead.`, { okText: 'Delete', danger: true }))) return;
      try { await api.deleteItem(it.id); toast(`${it.name} deleted`); await reload(); } catch (ex) { toast(ex.message, 'error'); }
    }
  });

  // ---- add / edit ----
  function itemForm(it) {
    const isPkg = it.type === 'package';
    // tests already in the package come first, so the owner sees what it holds before the full list
    const has = new Set(it.includes || []);
    const tests = items.filter((x) => x.type === 'test').sort((a, b) => has.has(b.id) - has.has(a.id));
    const m = modal(html`<h2>${it.id ? `Edit ${isPkg ? 'package' : 'test'}` : `New ${isPkg ? 'package' : 'test'}`}</h2>
      <form id="item-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="it-name">Name</label><input id="it-name" name="name" required value="${it.name || ''}" placeholder="${isPkg ? 'e.g. Women’s Wellness Package…' : 'e.g. Vitamin D (25-OH)…'}"></div>
        <div class="field-row three">
          <div class="field"><label for="it-price">Price (₹)</label><input id="it-price" name="price" type="number" inputmode="numeric" min="0" required value="${it.price ?? ''}"></div>
          <div class="field"><label for="it-mrp">MRP (₹) <span class="muted small">struck out</span></label><input id="it-mrp" name="mrp" type="number" inputmode="numeric" min="0" value="${it.mrp ?? ''}"></div>
          <div class="field"><label for="it-code">Code</label><input id="it-code" name="code" value="${it.code || ''}" autocapitalize="characters" placeholder="e.g. VITD…"></div>
        </div>
        ${isPkg ? html`<div class="field"><label for="it-tag">For whom</label><input id="it-tag" name="tag" value="${it.tag || ''}" placeholder="e.g. Women, Seniors, Diabetes…"></div>`
          : html`<div class="field-row">
            <div class="field"><label for="it-cat">Category</label><input id="it-cat" name="category" list="it-cats" required value="${it.category || ''}" placeholder="e.g. Vitamins & Minerals…"><datalist id="it-cats">${categories().map((c) => html`<option value="${c}"></option>`)}</datalist></div>
            <div class="field"><label for="it-params">Parameters</label><input id="it-params" name="parameters" type="number" inputmode="numeric" min="0" value="${it.parameters ?? ''}" placeholder="e.g. 24…"></div></div>`}
        <div class="field-row">
          <div class="field"><label for="it-sample">Sample</label><input id="it-sample" name="sample_type" value="${it.sample_type || (isPkg ? 'Blood & Urine' : 'Blood')}"></div>
          <div class="field"><label for="it-time">Report in</label><input id="it-time" name="report_time" value="${it.report_time || 'Same day'}"></div>
        </div>
        <div class="field"><label for="it-prep">Preparation</label><input id="it-prep" name="preparation" value="${it.preparation || 'No special preparation'}">
          <span class="hint">Include the word “fasting” to show a fasting warning to customers.</span></div>
        <div class="field"><label for="it-desc">Description</label><textarea id="it-desc" name="description" rows="2">${it.description || ''}</textarea></div>
        ${isPkg ? html`<div class="field"><span class="label">Tests included <span class="muted small" id="inc-count"></span></span>
          <input class="input" type="search" id="inc-q" placeholder="Filter tests…" aria-label="Filter tests" autocomplete="off">
          <div class="check-list" id="inc-list">${tests.map((x) => html`<label class="check" data-name="${x.name.toLowerCase()}"><input type="checkbox" name="includes" value="${x.id}" data-multi ${(it.includes || []).includes(x.id) ? 'checked' : ''}> <span>${x.name}</span><span class="muted small num">${money(x.price)}</span></label>`)}</div>
          <span class="hint" id="inc-worth"></span></div>` : ''}
        <label class="check"><input type="checkbox" name="popular" ${it.popular ? 'checked' : ''}> Show as popular</label>
        <label class="check"><input type="checkbox" name="active" ${it.active !== false ? 'checked' : ''}> Visible on the website</label>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${it.id ? 'Save' : 'Add'}</button></div>
      </form>`, { wide: true });
    const form = m.el.querySelector('#item-form');
    const worth = () => {
      if (!isPkg) return;
      const sel = [...form.querySelectorAll('[name=includes]:checked')].map((c) => byId(c.value));
      const sum = sel.reduce((s2, x) => s2 + Number(x.price), 0);
      m.el.querySelector('#inc-count').textContent = `(${sel.length} selected)`;
      m.el.querySelector('#inc-worth').textContent = sel.length ? `Separately these cost ${money(sum)}${Number(form.elements.price.value) ? `; the package saves the customer ${money(Math.max(0, sum - Number(form.elements.price.value)))}` : ''}.` : '';
    };
    worth();
    form.addEventListener('change', worth);
    form.addEventListener('input', (e) => {
      e.target.removeAttribute('aria-invalid');
      if (e.target.id === 'inc-q') { const q = e.target.value.toLowerCase(); m.el.querySelectorAll('#inc-list .check').forEach((l) => { l.hidden = !l.dataset.name.includes(q); }); }
      if (e.target.name === 'price') worth();
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form); const err = form.querySelector('.form-error');
      const bad = (msg, n) => { err.textContent = msg; err.hidden = false; if (n) { form.elements[n].setAttribute('aria-invalid', 'true'); form.elements[n].focus(); } };
      if (d.name.length < 2) return bad('Please enter a name.', 'name');
      if (d.price === null || d.price < 0) return bad('Please enter a price (₹0 or more).', 'price');
      if (d.mrp !== null && d.mrp < 0) return bad('MRP can’t be negative.', 'mrp');
      if (!isPkg && !d.category) return bad('Please choose a category.', 'category');
      const twin = items.find((x) => x.id !== it.id && x.name.trim().toLowerCase() === d.name.trim().toLowerCase());
      if (twin) return bad(`“${twin.name}” already exists${twin.active ? '' : ' (hidden)'}. Edit that one instead.`, 'name');
      const row = {
        ...it, name: d.name, price: Math.round(d.price), mrp: d.mrp === null ? null : Math.round(d.mrp), code: (d.code || '').toUpperCase() || null,
        sample_type: d.sample_type, report_time: d.report_time, preparation: d.preparation, description: d.description,
        popular: d.popular, active: d.active, type: it.type,
        ...(isPkg ? { tag: d.tag, includes: d.includes, category: 'Health Packages' } : { category: d.category, parameters: d.parameters }),
      };
      if (!row.id) { let id = slugify(d.name); let n = 2; while (byId(id)) id = `${slugify(d.name)}-${n++}`; row.id = id; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        const saved = await api.saveItem(row);
        // the list knows the new version at once, so an Edit right after the toast opens what was saved
        const now = { ...row, ...(saved && typeof saved === 'object' ? saved : {}) };
        items = byId(now.id) ? items.map((x) => (x.id === now.id ? now : x)) : [...items, now];
        m.close(); toast(`${row.name} saved`); draw(true); await reload();
      }
      catch (ex) { busy(btn, false); bad(ex.message); }
    });
  }

  // ---- bulk % change ----
  function bulkForm() {
    const inView = visible();
    const m = modal(html`<h2>Bulk price change</h2>
      <form id="bulk-form" novalidate>
        <div class="field"><label for="bk-scope">Apply to</label><select id="bk-scope" name="scope">
          <option value="view">Items in the current list (${inView.length})</option>
          <option value="tests">All tests</option><option value="packages">All packages</option>
          ${categories().map((c) => html`<option value="cat:${c}">Category: ${c}</option>`)}</select></div>
        <div class="field-row">
          <div class="field"><label for="bk-pct">Change by (%)</label><input id="bk-pct" name="pct" type="number" step="0.5" value="10" required><span class="hint">Use a minus sign to reduce, e.g. −5</span></div>
          <div class="field"><label for="bk-round">Round to</label><select id="bk-round" name="round"><option value="1">Nearest ₹1</option><option value="10" selected>Nearest ₹10</option><option value="50">Nearest ₹50</option></select></div>
        </div>
        <label class="check"><input type="checkbox" name="mrp"> Also change MRP by the same %</label>
        <div class="bulk-preview" id="bk-preview" aria-live="polite"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">Apply</button></div>
      </form>`);
    const form = m.el.querySelector('#bulk-form');
    const plan = () => {
      const d = formData(form);
      const scope = d.scope === 'view' ? inView : d.scope === 'tests' ? items.filter((i) => i.type === 'test') : d.scope === 'packages' ? items.filter((i) => i.type === 'package') : items.filter((i) => i.category === d.scope.slice(4));
      const k = 1 + (Number(d.pct) || 0) / 100; const step = Number(d.round);
      return scope.map((it) => ({ it, price: roundTo(Number(it.price) * k, step), mrp: d.mrp && it.mrp != null ? roundTo(Number(it.mrp) * k, step) : it.mrp }));
    };
    const preview = () => {
      const p = plan(); const pct = Number(form.elements.pct.value) || 0;
      render(m.el.querySelector('#bk-preview'), p.length ? html`<b>${p.length} item${p.length > 1 ? 's' : ''}</b> · ${pct > 0 ? '+' : ''}${pct}%
        <ul>${p.slice(0, 4).map((x) => html`<li>${x.it.name}: ${money(x.it.price)} → <b>${money(x.price)}</b></li>`)}${p.length > 4 ? html`<li class="muted">…and ${p.length - 4} more</li>` : ''}</ul>` : 'No items in this group.');
    };
    preview();
    form.addEventListener('input', preview); form.addEventListener('change', preview);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const p = plan(); const pct = Number(form.elements.pct.value);
      if (!p.length || !pct) { toast('Nothing to change', 'error'); return; }
      if (pct <= -90 || pct > 300) { toast('That change looks too large. Please check the %.', 'error'); return; }
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Updating…');
      try {
        await api.saveItemsBulk(p.map(({ it, price, mrp }) => ({ ...it, price, mrp }))); // full rows: the database needs every required column
        m.close(); toast(`${p.length} prices updated`); await reload();
      } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
    });
  }
}
