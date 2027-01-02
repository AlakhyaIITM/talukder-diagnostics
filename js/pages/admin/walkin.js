// Admin: new walk-in or phone booking (customer may or may not have an account).
import { html, render, $, money, toast, busy, todayISO, validPhone, normalizePhone, debounce, reveal } from '../../ui.js';
import { icon } from '../../icons.js';
import { labsOf } from '../../labs.js';
import { api } from '../../api/index.js';
import { store, itemById } from '../../store.js';
import { cartTotals, priceOf } from '../../pricing.js';
import { searchItems } from '../../search.js';
import { GENDER, ageFromDob } from '../../people.js';
import { setTitle, go } from '../../nav.js';
import { shell } from './shared.js';
import { referrerField, wireReferrerField, readReferrer } from '../../referrals.js';
import { referrerForm } from './referrals.js';

export default async function walkin(root, { query }) {
  setTitle('New booking · Admin');
  const s = store.settings;
  const [customers, referrers, blacklist] = await Promise.all([api.listCustomers(), api.listReferrerNames().catch(() => []), api.listBlacklist().catch(() => [])]);
  const staff = customers.filter((c) => c.role === 'collector');
  const st = { items: [], customer: null, collection: 'lab' };

  render(root, shell('new', 'New booking', html`
    <form id="walkin" class="detail-grid" novalidate>
      <div class="stack">
        <div class="form-error" id="wk-error" role="alert" hidden></div>
        <section class="card card-pad">
          <h2 class="step-title"><span class="step-no">1</span>Patient</h2>
          <div class="field"><label for="wk-phone">Mobile number</label>
            <div class="phone-input"><span>+91</span><input id="wk-phone" name="phone" type="tel" inputmode="numeric" autocomplete="off" required placeholder="10-digit number…" value="${query.get('phone') || ''}"></div>
            <span class="hint" id="wk-match" aria-live="polite">If the number has an account, the booking shows in their dashboard.</span>
            <p class="notice notice-bad" id="wk-black" role="alert" hidden></p></div>
          <div class="field"><label for="wk-name">Patient name</label><input id="wk-name" name="patient_name" required autocomplete="off" placeholder="e.g. Alakhya Sarkar…"></div>
          <div class="field-row pair">
            <div class="field"><label for="wk-age">Age</label><input id="wk-age" name="age" type="number" inputmode="numeric" min="0" max="120" placeholder="Years…"></div>
            <div class="field"><label for="wk-gender">Gender</label><select id="wk-gender" name="gender"><option value="">Select…</option>${Object.entries(GENDER).map(([k, v]) => html`<option value="${k}">${v}</option>`)}</select></div>
          </div>
        </section>

        <section class="card card-pad">
          <h2 class="step-title"><span class="step-no">2</span>Tests</h2>
          <div class="search-input"><span aria-hidden="true">${icon('search')}</span>
            <input id="wk-search" type="search" placeholder="Search tests or packages…" aria-label="Search tests to add" autocomplete="off" spellcheck="false"></div>
          <ul id="wk-results" class="pick-list" aria-label="Search results"></ul>
          <ul id="wk-items" class="picked-list" aria-label="Selected tests"></ul>
        </section>

        <section class="card card-pad">
          <h2 class="step-title"><span class="step-no">3</span>Where & when</h2>
          <div class="option-cards">
            <label class="option-card"><input type="radio" name="collection" value="lab" checked><b>${icon('pin')} At the lab</b><span>Walk-in</span></label>
            <label class="option-card"><input type="radio" name="collection" value="home"><b>${icon('home')} Home collection</b><span>${Number(s.home_collection_fee) ? `Normally ${money(s.home_collection_fee)}` : 'Free'}</span></label>
          </div>
          <div class="field" id="wk-addr-box" hidden style="margin-top:16px"><label for="wk-addr">Address</label><textarea id="wk-addr" name="address" rows="2" placeholder="House / flat, street, area, landmark, PIN…"></textarea></div>
          ${labsOf(s).length > 1 ? html`<div class="field" style="margin:16px 0 0"><label for="wk-lab">Lab</label><select id="wk-lab" name="lab_id">${labsOf(s).map((l) => html`<option value="${l.id}">${l.name}</option>`)}</select></div>` : ''}
          <div class="field-row" style="margin-top:16px">
            <div class="field"><label for="wk-date">Date</label><input id="wk-date" name="slot_date" type="date" value="${todayISO()}" required></div>
            <div class="field"><label for="wk-slot">Time</label><select id="wk-slot" name="slot_time"><option value="Walk-in">Now (walk-in)</option>${(s.slots || []).map((sl) => html`<option>${sl}</option>`)}</select></div>
          </div>
          <div class="field"><label for="wk-status">Status</label><select id="wk-status" name="status">
            <option value="confirmed">Confirmed</option><option value="sample_collected">Sample already collected</option><option value="pending">New (to confirm)</option></select></div>
          ${referrerField(referrers, { id: 'wk-ref', label: 'Referred by', canAdd: true })}
          ${staff.length ? html`<div class="field" id="wk-drawn-box" hidden><label for="wk-drawn">Sample drawn by</label><select id="wk-drawn" name="drawn_by">
            <option value="">Me (owner)</option>${staff.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select>
            <span class="hint">Staff earn their incentive for samples they draw.</span></div>` : ''}
          <div class="field" style="margin-bottom:0"><label for="wk-notes">Lab notes</label><textarea id="wk-notes" name="admin_notes" rows="2" placeholder="Only staff see this…"></textarea></div>
        </section>
      </div>
      <aside class="card card-pad sticky-side">
        <h2 class="side-title">Summary</h2>
        <div id="wk-summary"></div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">Create booking</button>
        <p class="small muted center" style="margin-top:10px">Running offers are applied automatically. Extra discounts go on the invoice.</p>
      </aside>
    </form>`));

  const form = $('#walkin', root);
  wireReferrerField(form, { referrers, add: () => referrerForm() });
  const err = $('#wk-error', root);
  const totals = () => cartTotals(st.items, store.offers, null, s, st.collection);

  const drawItems = () => {
    render($('#wk-items', root), st.items.length ? st.items.map((it) => html`<li>
      <span><b>${it.name}</b><span class="sub">${it.description || (it.type === 'package' ? 'Package' : it.category)}</span></span>
      <span class="num">${money(priceOf(it, store.offers).final)}</span>
      <button type="button" class="icon-btn" data-drop="${it.id}" aria-label="Remove ${it.name}">${icon('x')}</button></li>`)
      : html`<li class="muted small picked-empty">No tests added yet.</li>`);
    const t = totals();
    render($('#wk-summary', root), html`<div class="summary">
      <div class="summary-line"><span>Tests (${t.lines.length})</span><span class="num">${money(t.subtotal)}</span></div>
      ${t.offerDiscount ? html`<div class="summary-line discount"><span>Offers</span><span class="num">−${money(t.offerDiscount)}</span></div>` : ''}
      ${st.collection === 'home' ? html`<div class="summary-line"><span>Home collection</span><span>${t.homeCharge ? money(t.homeCharge) : html`<span class="free-tag">FREE</span>`}</span></div>` : ''}
      <div class="summary-line total"><span>Total</span><span class="num">${money(t.total)}</span></div></div>`);
  };
  const drawResults = (q) => {
    const res = q ? searchItems(store.items, q, itemById).filter((it) => !st.items.some((x) => x.id === it.id)).slice(0, 8) : [];
    render($('#wk-results', root), res.map((it) => html`<li><button type="button" data-add="${it.id}">
      <span><b>${it.name}</b><span class="sub">${it.description || (it.type === 'package' ? 'Package' : it.category)}</span></span>
      <span class="num">${money(priceOf(it, store.offers).final)}</span>${icon('plus')}</button></li>`));
  };
  const lookup = () => {
    const ph = normalizePhone(form.elements.phone.value);
    st.customer = validPhone(ph) ? customers.find((c) => c.phone === ph) || null : null;
    const hint = $('#wk-match', root);
    const listed = validPhone(ph) && blacklist.find((x) => x.phone === ph);
    const warn = $('#wk-black', root); reveal(warn, !!listed);
    if (listed) warn.textContent = `Blacklisted: ${listed.name || 'this patient'} ${Number(listed.amount_due) > 0 ? `left ₹${Number(listed.amount_due).toLocaleString('en-IN')} unpaid${listed.reason ? ` (${listed.reason})` : ''}. Ask them to clear it first` : `missed a booking${listed.reason ? ` (${listed.reason})` : ''}. Consider asking for an advance`}; you can still book if you choose.`;
    if (st.customer) {
      // anyone can sign up with any number, so the account may not be the patient's: staff ask first
      hint.innerHTML = html`${icon('check')} Account found: <b>${st.customer.name}</b>.
        <label class="check"><input type="checkbox" name="link_account"> The patient says this account is theirs: show the booking in its dashboard</label>`.s;
      hint.classList.add('ok');
      const c = st.customer;
      if (!form.elements.patient_name.value) form.elements.patient_name.value = c.name;
      if (!form.elements.age.value && ageFromDob(c.dob) !== '') form.elements.age.value = ageFromDob(c.dob);
      if (!form.elements.gender.value && c.gender) form.elements.gender.value = c.gender;
      if (!form.elements.address.value && c.address) form.elements.address.value = c.address;
    } else {
      hint.textContent = validPhone(ph) ? 'No account with this number: it will be saved as a walk-in booking.' : 'If the number has an account, you can show the booking in its dashboard.';
      hint.classList.remove('ok');
    }
  };
  // "Book for a patient" on a test page opens this form with that test added
  const pre = query.get('item') && store.items.find((i) => i.id === query.get('item') && i.active !== false);
  if (pre) st.items.push(pre);
  drawItems(); lookup();

  form.elements.phone.addEventListener('input', lookup);
  $('#wk-search', root).addEventListener('input', debounce((e) => drawResults(e.target.value.trim()), 120));
  form.addEventListener('click', (e) => {
    const add = e.target.closest('[data-add]');
    if (add) {
      st.items.push(store.items.find((i) => i.id === add.dataset.add));
      const q = $('#wk-search', root); q.value = ''; drawResults(''); drawItems(); q.focus();
    }
    const drop = e.target.closest('[data-drop]');
    if (drop) { st.items = st.items.filter((i) => i.id !== drop.dataset.drop); drawItems(); }
  });
  form.addEventListener('change', (e) => {
    if (e.target.name === 'status' && $('#wk-drawn-box', root)) reveal($('#wk-drawn-box', root), e.target.value === 'sample_collected');
    if (e.target.name === 'collection') {
      st.collection = e.target.value;
      reveal($('#wk-addr-box', root), st.collection === 'home');
      drawItems();
    }
  });
  form.addEventListener('input', (e) => e.target.removeAttribute?.('aria-invalid'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const f = form.elements; const v = (n) => (f[n]?.value || '').trim();
    const bad = (msg, n) => { err.textContent = msg; err.hidden = false; if (n) { f[n].setAttribute('aria-invalid', 'true'); f[n].focus(); } else err.scrollIntoView({ block: 'center' }); };
    if (!validPhone(v('phone'))) return bad('Please enter a valid 10-digit mobile number.', 'phone');
    if (v('patient_name').length < 2) return bad('Please enter the patient’s name.', 'patient_name');
    if (v('age') !== '' && !(Number(v('age')) >= 0 && Number(v('age')) <= 120)) return bad('Please enter a valid age.', 'age');
    if (!st.items.length) return bad('Please add at least one test.', null);
    if (st.collection === 'home' && v('address').length < 5) return bad('Please enter the address for home collection.', 'address');
    if (!v('slot_date')) return bad('Please choose a date.', 'slot_date');
    const t = totals();
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
    try {
      const b = await api.createBooking({
        user_id: st.customer && form.elements.link_account?.checked ? st.customer.id : null, source: 'walkin', status: v('status'),
        patient_name: v('patient_name'), patient_age: v('age') === '' ? null : Number(v('age')), patient_gender: v('gender'),
        phone: normalizePhone(v('phone')), collection_type: st.collection, address: st.collection === 'home' ? v('address') : '',
        slot_date: v('slot_date'), slot_time: v('slot_time'), lab_id: v('lab_id'),
        items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount, coupon_code: null, coupon_discount: 0,
        home_charge: t.homeCharge, total: t.total, ...readReferrer(form, referrers), drawn_by: v('status') === 'sample_collected' ? v('drawn_by') || null : null, admin_notes: v('admin_notes'), notes: '',
      });
      toast(`Booking ${b.booking_no} created`);
      go(`#/admin/booking/${b.id}`);
    } catch (ex) { busy(btn, false); bad(ex.message, null); }
  });
}
