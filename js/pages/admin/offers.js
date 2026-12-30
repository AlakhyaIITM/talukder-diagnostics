// Admin: automatic offers and coupon codes.
import { html, render, $, money, toast, busy, saving, formData, modal, confirmBox, fmtDate, todayISO, addDays, reveal } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { refreshCatalog } from '../../store.js';
import { offerIsLive } from '../../pricing.js';
import { setTitle } from '../../nav.js';
import { shell } from './shared.js';

const APPLIES = { all: 'Everything', tests: 'All tests', packages: 'All packages', selected: 'Selected items' };

function stateOf(o) {
  const t = todayISO();
  if (!o.active) return ['Off', 'st-cancelled'];
  if (o.start_date && t < o.start_date) return ['Scheduled', 'st-confirmed'];
  if (o.end_date && t > o.end_date) return ['Expired', 'st-cancelled'];
  return ['Live', 'st-completed'];
}
const valueText = (o) => (o.discount_type === 'percent' ? `${Number(o.value)}% off${o.max_discount ? ` (max ${money(o.max_discount)})` : ''}` : `${money(o.value)} off`);

export default async function offersPage(root) {
  setTitle('Offers · Admin');
  let [offers, items] = await Promise.all([api.listOffers({ includeAll: true }), api.listItems({ includeInactive: true })]);

  const draw = () => {
    const sorted = [...offers].sort((a, b) => Number(offerIsLive(b)) - Number(offerIsLive(a)));
    render(root, shell('offers', 'Offers & coupons', html`
      <p class="muted admin-intro">Automatic offers apply to everyone; the best one wins for each test. Coupons work only when the customer enters the code. Tick “Show on website” to advertise a coupon.</p>
      ${sorted.length ? html`<ul class="offer-admin-list">${sorted.map((o) => { const [label, cls] = stateOf(o); return html`<li class="card offer-admin">
        <div class="offer-admin-main">
          <div class="row"><span class="badge ${cls}">${label}</span>${o.coupon_code ? html`<code class="code-pill" translate="no">${o.coupon_code}</code>` : html`<span class="mini-tag">Automatic</span>`}${o.show_banner ? html`<span class="mini-tag">On website</span>` : ''}</div>
          <b class="offer-admin-title">${o.title}</b>
          <span class="sub">${valueText(o)} · ${APPLIES[o.applies_to]}${o.applies_to === 'selected' ? ` (${(o.item_ids || []).length})` : ''}${o.min_order ? ` · min order ${money(o.min_order)}` : ''}</span>
          <span class="sub">${o.start_date ? fmtDate(o.start_date) : 'Any time'} → ${o.end_date ? fmtDate(o.end_date) : 'no end date'}</span>
        </div>
        <div class="offer-admin-actions">
          <label class="switch"><input type="checkbox" data-toggle="${o.id}" ${o.active ? 'checked' : ''} aria-label="Offer on: ${o.title}"><span></span></label>
          <button class="icon-btn" data-edit="${o.id}" aria-label="Edit ${o.title}">${icon('edit')}</button>
          <button class="icon-btn" data-del="${o.id}" aria-label="Delete ${o.title}">${icon('trash')}</button>
        </div></li>`; })}</ul>`
      : html`<div class="empty card card-pad"><div class="empty-icon">${icon('tag')}</div><h2>No offers yet</h2><p>Create a festive discount or a coupon for first-time customers.</p></div>`}`,
    html`<button class="btn btn-outline btn-sm" data-new="coupon">${icon('plus')} Coupon</button><button class="btn btn-primary btn-sm" data-new="auto">${icon('plus')} Automatic offer</button>`));
  };
  draw();
  const reload = async () => { offers = await api.listOffers({ includeAll: true }); await refreshCatalog(); draw(); };

  root.addEventListener('change', async (e) => {
    const id = e.target.dataset.toggle; if (!id) return;
    const o = offers.find((x) => x.id === id);
    const s = saving(e.target);
    try { await api.saveOffer({ ...o, active: e.target.checked }); s.ok(); toast(e.target.checked ? `${o.title} is on` : `${o.title} switched off`); await reload(); }
    catch (ex) { s.fail(); toast(ex.message, 'error'); e.target.checked = !e.target.checked; }
  });
  root.addEventListener('click', async (e) => {
    const nw = e.target.closest('[data-new]');
    if (nw) return offerForm({ discount_type: 'percent', applies_to: 'all', active: true, show_banner: nw.dataset.new === 'auto', start_date: todayISO(), end_date: addDays(todayISO(), 30), coupon_code: nw.dataset.new === 'coupon' ? '' : null });
    const ed = e.target.closest('[data-edit]'); if (ed) return offerForm(offers.find((o) => o.id === ed.dataset.edit));
    const del = e.target.closest('[data-del]');
    if (del) {
      const o = offers.find((x) => x.id === del.dataset.del);
      if (!(await confirmBox(`Delete “${o.title}”? Past bookings keep the discount they got. To pause it, switch it off instead.`, { okText: 'Delete', danger: true }))) return;
      try { await api.deleteOffer(o.id); toast('Offer deleted'); await reload(); } catch (ex) { toast(ex.message, 'error'); }
    }
  });

  function offerForm(o) {
    const isCoupon = o.coupon_code !== null && o.coupon_code !== undefined;
    const m = modal(html`<h2>${o.id ? 'Edit' : 'New'} ${isCoupon ? 'coupon' : 'automatic offer'}</h2>
      <form id="offer-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="of-title">Title</label><input id="of-title" name="title" required value="${o.title || ''}" placeholder="e.g. Winter Wellness — 20% off packages…"></div>
        ${isCoupon ? html`<div class="field"><label for="of-code">Coupon code</label><input id="of-code" name="coupon_code" required value="${o.coupon_code || ''}" autocapitalize="characters" spellcheck="false" placeholder="e.g. FIRST100…" class="mono-input"><span class="hint">Letters and numbers only. Customers type this in the cart.</span></div>` : ''}
        <div class="field"><label for="of-desc">Short description</label><input id="of-desc" name="description" value="${o.description || ''}" placeholder="Shown on the offers page…"></div>
        <div class="field-row three">
          <div class="field"><label for="of-type">Discount</label><select id="of-type" name="discount_type"><option value="percent" ${o.discount_type === 'percent' ? 'selected' : ''}>% off</option><option value="flat" ${o.discount_type === 'flat' ? 'selected' : ''}>₹ off</option></select></div>
          <div class="field"><label for="of-value">Value</label><input id="of-value" name="value" type="number" inputmode="numeric" min="0" step="1" required value="${o.value ?? ''}"></div>
          <div class="field"><label for="of-max">Max discount (₹)</label><input id="of-max" name="max_discount" type="number" inputmode="numeric" min="0" value="${o.max_discount ?? ''}" placeholder="No limit"></div>
        </div>
        <div class="field-row">
          <div class="field"><label for="of-applies">Applies to</label><select id="of-applies" name="applies_to">${Object.entries(APPLIES).map(([k, v]) => html`<option value="${k}" ${o.applies_to === k ? 'selected' : ''}>${v}</option>`)}</select></div>
          <div class="field"><label for="of-min">Minimum order (₹)</label><input id="of-min" name="min_order" type="number" inputmode="numeric" min="0" value="${o.min_order ?? ''}" placeholder="None"></div>
          <div class="field"><label for="of-uses">Uses per customer</label><input id="of-uses" name="uses_per_customer" type="number" inputmode="numeric" min="1" step="1" value="${o.uses_per_customer ?? ''}" placeholder="No limit" aria-describedby="of-uses-hint"><span class="hint" id="of-uses-hint">Coupons only: how many bookings one account can use it on.</span></div>
        </div>
        <div class="field" id="of-items-box" ${o.applies_to === 'selected' ? '' : 'hidden'}><span class="label">Items</span>
          <input class="input" type="search" id="of-items-q" placeholder="Filter…" aria-label="Filter items" autocomplete="off">
          <div class="check-list" id="of-items">${items.map((x) => html`<label class="check" data-name="${x.name.toLowerCase()}"><input type="checkbox" name="item_ids" value="${x.id}" data-multi ${(o.item_ids || []).includes(x.id) ? 'checked' : ''}> <span>${x.name}</span><span class="muted small">${x.type === 'package' ? 'Package' : x.category}</span></label>`)}</div></div>
        <div class="field-row">
          <div class="field"><label for="of-start">Starts</label><input id="of-start" name="start_date" type="date" value="${o.start_date || ''}"></div>
          <div class="field"><label for="of-end">Ends</label><input id="of-end" name="end_date" type="date" value="${o.end_date || ''}"></div>
        </div>
        <label class="check"><input type="checkbox" name="active" ${o.active ? 'checked' : ''}> On</label>
        <label class="check"><input type="checkbox" name="show_banner" ${o.show_banner ? 'checked' : ''}> Show on the website${isCoupon ? ' (otherwise the code stays secret)' : ' (banner on the home page)'}</label>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${o.id ? 'Save' : 'Create'}</button></div>
      </form>`, { wide: true });
    const form = m.el.querySelector('#offer-form');
    form.addEventListener('change', (e) => { if (e.target.name === 'applies_to') reveal(m.el.querySelector('#of-items-box'), e.target.value === 'selected'); });
    form.addEventListener('input', (e) => {
      e.target.removeAttribute('aria-invalid');
      if (e.target.id === 'of-items-q') { const q = e.target.value.toLowerCase(); m.el.querySelectorAll('#of-items .check').forEach((l) => { l.hidden = !l.dataset.name.includes(q); }); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form); const err = form.querySelector('.form-error');
      const bad = (msg, n) => { err.textContent = msg; err.hidden = false; if (n) { form.elements[n].setAttribute('aria-invalid', 'true'); form.elements[n].focus(); } };
      if (d.title.length < 3) return bad('Please enter a title.', 'title');
      const code = isCoupon ? String(d.coupon_code || '').toUpperCase().replace(/\s+/g, '') : null;
      if (isCoupon && !/^[A-Z0-9]{3,20}$/.test(code)) return bad('Coupon code: 3–20 letters or numbers, no spaces.', 'coupon_code');
      if (isCoupon && offers.some((x) => x.id !== o.id && x.coupon_code === code)) return bad(`The code ${code} is already used.`, 'coupon_code');
      if (!(d.value > 0)) return bad('Please enter a discount value.', 'value');
      if (d.discount_type === 'percent' && d.value > 100) return bad('A % discount can’t be more than 100.', 'value');
      if (d.applies_to === 'selected' && !(d.item_ids || []).length) return bad('Choose at least one item.', null);
      if (d.start_date && d.end_date && d.end_date < d.start_date) return bad('The end date is before the start date.', 'end_date');
      const row = {
        ...(o.id ? { id: o.id } : {}), title: d.title, description: d.description, discount_type: d.discount_type, value: d.value,
        max_discount: d.max_discount || null, min_order: d.min_order || null, applies_to: d.applies_to,
        item_ids: d.applies_to === 'selected' ? d.item_ids : [], coupon_code: code,
        uses_per_customer: code && Number(d.uses_per_customer) >= 1 ? Math.round(Number(d.uses_per_customer)) : null,
        start_date: d.start_date || null, end_date: d.end_date || null, active: d.active, show_banner: d.show_banner,
      };
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try { await api.saveOffer(row); m.close(); toast(`${row.title} saved`); await reload(); }
      catch (ex) { busy(btn, false); bad(/duplicate|unique/i.test(ex.message) ? `The code ${code} is already used.` : ex.message); }
    });
  }
}
