// Checkout: who is the patient, home or lab, address, date + slot, extras, confirm.
// With ?rx=1 it books from a doctor's prescription alone: no tests are chosen, the lab reads the
// prescription, calls the patient and sets the tests (the cart is left as it is).
import { html, render, $, $$, money, toast, busy, todayISO, addDays, fmtDate, validPhone, normalizePhone, enterFx, swapFx } from '../ui.js';
import { needsFasting } from '../items.js';
import { icon } from '../icons.js';
import { labsOf, labMapLink } from '../labs.js';
import { api } from '../api/index.js';
import { store, cartItems, clearCart, restoreCoupon, setCoupon, notify } from '../store.js';
import { cartTotals, homeIsFree } from '../pricing.js';
import { orderSummary } from '../components.js';
import { slotIsPast } from '../slots.js';
import { RELATIONS, GENDER, ageFromDob } from '../people.js';
import { POLICY_VERSION, isChild } from '../legal.js';
import { go, setTitle } from '../nav.js';

// The address for a GPS point, when the patient taps "Use my current location" (only the point is sent).
// With the lab's Google key (Admin → Settings, the one the reviews use), Google Maps' nearby places give a
// landmark and the area, town and PIN: far more than OpenStreetMap knows around Falakata and Jateswar, which
// is the fallback. The house number is never known, so the patient adds it.
const LANDMARK = new Set(['school', 'secondary_school', 'primary_school', 'university', 'hospital', 'doctor', 'pharmacy', 'hindu_temple',
  'mosque', 'church', 'place_of_worship', 'bank', 'atm', 'post_office', 'police', 'train_station', 'bus_station', 'transit_station',
  'market', 'supermarket', 'park', 'government_office', 'city_hall', 'gas_station', 'shopping_mall', 'stadium', 'library']);
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180));

async function googlePlaceName(loc, key, signal) {
  const r = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.displayName,places.location,places.types,places.addressComponents' },
    body: JSON.stringify({ maxResultCount: 20, rankPreference: 'DISTANCE', languageCode: 'en', locationRestriction: { circle: { center: { latitude: loc.lat, longitude: loc.lng }, radius: 1500 } } }),
  });
  if (!r.ok) throw new Error(`Nearby search failed (${r.status})`);
  const places = ((await r.json()).places || []).map((p) => ({
    name: (p.displayName?.text || '').trim(), types: p.types || [], parts: p.addressComponents || [],
    m: p.location ? metres(loc, { lat: p.location.latitude, lng: p.location.longitude }) : Infinity,
  })).filter((p) => p.name && p.m < Infinity).sort((a, b) => a.m - b.m);
  if (!places.length) return '';
  // a landmark people know (a school, temple, bank…) within 500 m, else the nearest named place
  const mark = places.find((p) => p.m <= 500 && p.types.some((t) => LANDMARK.has(t))) || places[0];
  // address parts from the landmark first, then the other places. In India Google gives the block as
  // level 4, the district as level 3 and the division ("Jalpaiguri Division") as level 2, which isn't
  // part of a postal address; a "road" that is only a plus code ("J43R GHG") is left out.
  const part = (...types) => { for (const p of [mark, ...places]) for (const c of p.parts) if (types.some((t) => c.types?.includes(t))) return (c.longText || '').trim(); return ''; };
  const street = [mark, ...places].flatMap((p) => p.parts).filter((c) => c.types?.includes('route'))
    .map((c) => (c.longText || '').trim()).find((t) => t && !/^[0-9A-Z]{4}\s?[0-9A-Z]{2,3}$/.test(t)) || '';
  const area = part('sublocality_level_2', 'sublocality_level_1', 'sublocality', 'neighborhood');
  const town = part('locality');
  const block = part('administrative_area_level_4');
  const lvl3 = part('administrative_area_level_3'); const lvl2 = part('administrative_area_level_2');
  const district = lvl3 || (/division$/i.test(lvl2) ? '' : lvl2);
  const pin = part('postal_code');
  const near = `Near ${mark.name}${mark.m >= 50 ? ` (about ${mark.m < 1000 ? `${Math.round(mark.m / 10) * 10} m` : `${(mark.m / 1000).toFixed(1)} km`})` : ''}`;
  return [...new Set([near, street, area, town, block, district].filter(Boolean)), pin ? `PIN ${pin}` : ''].filter(Boolean).join(', ');
}

async function osmPlaceName({ lat, lng }, signal) {
  const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&accept-language=en&lat=${lat}&lon=${lng}`, { signal });
  if (!r.ok) return '';
  const j = await r.json(); const a = j.address || {};
  const parts = [a.amenity || a.shop || a.building ? `Near ${a.amenity || a.shop || a.building}` : '', a.house_number && a.road ? `${a.house_number} ${a.road}` : a.road,
    a.neighbourhood || a.suburb || a.hamlet || a.quarter, a.village || a.town || a.city, a.county, a.state_district, a.postcode ? `PIN ${a.postcode}` : ''];
  const s = [...new Set(parts.filter(Boolean))].join(', ');
  const text = s || (j.display_name || '').split(', ').slice(0, 5).join(', ');
  return { text, from: text ? '© OpenStreetMap contributors' : '' };
}

async function placeName(loc, key = '') {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
  try {
    if (key) { const g = await googlePlaceName(loc, key, ctl.signal).catch((e) => { console.warn('Nearby places:', e.message); return ''; }); if (g) return { text: g, from: 'Google Maps' }; }
    return await osmPlaceName(loc, ctl.signal);
  } finally { clearTimeout(t); }
}


export default async function checkoutPage(app, { query } = {}) {
  const rxMode = query?.get('rx') === '1';
  setTitle(rxMode ? 'Book with a prescription' : 'Book your visit');
  if (!rxMode && !cartItems().length) { go('#/cart'); return; }
  const lineItems = () => (rxMode ? [] : cartItems());
  const root = document.createElement('div');
  app.append(root);

  const s = store.settings;
  const me = store.profile;
  // Age isn't kept on the profile (only a date of birth is), so with no date of birth the field is filled with
  // the age given on the patient's last booking for themselves. It stays editable: a new age typed here is
  // saved with this booking and fills the field next time.
  const dobAge = ageFromDob(me.dob);
  const lastOwnAge = async () => {
    if (dobAge !== '') return null;
    const self = (me.name || '').trim().toLowerCase();
    const b = (await api.listMyBookings().catch(() => [])).find((x) => !x.family_member_id && x.patient_age != null && (x.patient_name || '').trim().toLowerCase() === self);
    return b ? Number(b.patient_age) : null;
  };
  const [family, , ownAge] = await Promise.all([api.listFamily().catch(() => []), restoreCoupon(), lastOwnAge()]); // who referred the patient is recorded by the lab, not asked here
  const days = Math.max(1, Number(s.booking_days_ahead) || 14);
  const slots = s.slots || [];
  const fee = Number(s.home_collection_fee) || 0;

  // form state, kept across re-renders
  const st = {
    patient: 'self', // 'self' | family id | 'new'
    collection: s.home_collection_enabled === false ? 'lab' : 'home',
    date: todayISO(),
    slot: '',
    counts: {},
    // the lab whose name is in the customer's saved address, else the first one
    lab: (labsOf(s).find((l) => l.name && (me.address || '').toLowerCase().includes(l.name.toLowerCase())) || labsOf(s)[0]).id,
    loc: null, // { lat, lng } when the customer shares their location
  };
  const labs = Array.isArray(s.labs) ? s.labs : [];
  const labOf = () => labsOf(s).find((l) => l.id === st.lab) || labsOf(s)[0];
  const labAddr = () => labOf().address;

  const freeDate = async () => {
    // first date (from today) with at least one bookable slot
    for (let i = 0; i <= days; i++) {
      const d = addDays(todayISO(), i);
      if (slots.some((sl) => !slotIsPast(d, sl))) return d;
    }
    return todayISO();
  };
  st.date = await freeDate();
  st.counts = await api.slotCounts(st.date).catch(() => ({}));

  const totals = () => cartTotals(lineItems(), store.offers, rxMode ? null : store.coupon, s, st.collection);
  const cap = Number(s.slot_capacity) || 0;
  const slotFull = (sl) => st.collection === 'home' && cap && (st.counts[sl] || 0) >= cap;

  const dateChips = () => Array.from({ length: days + 1 }, (_, i) => addDays(todayISO(), i)).map((d, i) => {
    const dt = new Date(d + 'T00:00:00');
    const allPast = slots.every((sl) => slotIsPast(d, sl));
    return html`<label class="date-chip ${allPast ? 'disabled' : ''}">
      <input type="radio" name="date" value="${d}" ${d === st.date ? 'checked' : ''} ${allPast ? 'disabled' : ''}>
      <small>${i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dt.toLocaleDateString('en-IN', { weekday: 'short' })}</small>
      <b>${dt.getDate()}</b><small>${dt.toLocaleDateString('en-IN', { month: 'short' })}</small></label>`;
  });

  const slotGrid = () => {
    const list = slots.map((sl) => ({ sl, past: slotIsPast(st.date, sl), full: slotFull(sl) }));
    if (st.slot && list.some((x) => x.sl === st.slot && (x.past || x.full))) st.slot = '';
    return html`<div class="slot-grid" role="radiogroup" aria-label="Time slot">${list.map(({ sl, past, full }) => html`
      <label class="slot-chip ${past || full ? 'disabled' : ''}">
        <input type="radio" name="slot" value="${sl}" ${sl === st.slot ? 'checked' : ''} ${past || full ? 'disabled' : ''}>
        <span>${sl}</span>${full && !past ? html`<small>Full</small>` : ''}</label>`)}</div>
      ${list.every((x) => x.past || x.full) ? html`<p class="field-error">No slots left on this day. Please pick another date.</p>` : ''}`;
  };

  const patientFields = () => {
    if (st.patient === 'self') {
      return html`<div class="field-row">
        <div class="field"><label for="c-age">Your age</label><input id="c-age" name="age" type="number" inputmode="numeric" min="0" max="120" required value="${dobAge !== '' ? dobAge : ownAge ?? ''}" placeholder="Years…"></div>
        <div class="field"><label for="c-gender">Gender</label>${genderSelect(me.gender)}</div></div>`;
    }
    if (st.patient === 'new') {
      return html`<div class="field"><label for="c-pname">Patient’s full name</label><input id="c-pname" name="patient_name" required autocomplete="off" placeholder="e.g. Alakhya Sarkar…"></div>
        <div class="field-row three">
          <div class="field"><label for="c-age">Age</label><input id="c-age" name="age" type="number" inputmode="numeric" min="0" max="120" required placeholder="Years…"></div>
          <div class="field"><label for="c-gender">Gender</label>${genderSelect('')}</div>
          <div class="field"><label for="c-rel">Relation</label><select id="c-rel" name="relation">${RELATIONS.map((r) => html`<option>${r}</option>`)}</select></div>
        </div>
        <label class="check"><input type="checkbox" name="save_family" checked> Save to my family members for next time</label>`;
    }
    return '';
  };
  const genderSelect = (g) => html`<select id="c-gender" name="gender" required>
    <option value="" ${!g ? 'selected' : ''} disabled>Select…</option>
    ${Object.entries(GENDER).map(([k, v]) => html`<option value="${k}" ${g === k ? 'selected' : ''}>${v}</option>`)}</select>`;

  const homeFree = () => homeIsFree(s, cartTotals(lineItems(), store.offers, rxMode ? null : store.coupon, s, 'lab').total);
  let step = 0; const no = () => ++step;

  render(root, html`<div class="container">
    <header class="page-head"><h1>${rxMode ? 'Book with your prescription' : 'Book your visit'}</h1><p>${rxMode ? 'Send us the prescription and a time. We’ll call to confirm the tests and the price. Pay at your visit.' : 'No payment now — pay at your visit by cash, UPI or card.'}</p></header>
    <form id="checkout" class="detail-grid" novalidate>
      <div class="stack">
        <div class="form-error" id="co-error" role="alert" hidden></div>
        ${rxMode ? html`<section class="card card-pad" aria-labelledby="h-rx">
          <h2 class="step-title" id="h-rx"><span class="step-no">${no()}</span>Your prescription</h2>
          <div class="field" style="margin-bottom:0"><label for="c-rx">Photo or PDF of the doctor’s prescription</label>
            <input id="c-rx" name="prescription" type="file" accept="image/*,application/pdf" required aria-describedby="c-rx-hint">
            <span class="hint" id="c-rx-hint">Up to 3 MB. Make sure the test names can be read. On a phone you can take the photo now.</span>
            <div class="rx-preview" id="c-rx-preview" aria-live="polite" hidden></div></div>
        </section>` : ''}

        <section class="card card-pad" aria-labelledby="h-patient">
          <h2 class="step-title" id="h-patient"><span class="step-no">${no()}</span>Who is the test for?</h2>
          <div class="option-cards" id="patient-cards">
            <label class="option-card"><input type="radio" name="patient" value="self" checked><b>Myself</b><span>${me.name}</span></label>
            ${family.map((f) => html`<label class="option-card"><input type="radio" name="patient" value="${f.id}"><b>${f.name}</b><span>${f.relation}${f.age ? ` · ${f.age} yrs` : ''}</span></label>`)}
            <label class="option-card"><input type="radio" name="patient" value="new"><b>${icon('plus')} Someone else</b><span>Family or friend</span></label>
          </div>
          <div id="patient-fields" class="patient-fields">${patientFields()}</div>
          <div class="field" style="margin-bottom:0"><label for="c-phone">Contact number</label>
            <div class="phone-input"><span>+91</span><input id="c-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" required value="${me.phone || ''}"></div>
            <span class="hint">We’ll call or WhatsApp this number to confirm.</span></div>
        </section>

        <section class="card card-pad" aria-labelledby="h-where">
          <h2 class="step-title" id="h-where"><span class="step-no">${no()}</span>Where should we collect the sample?</h2>
          <div class="option-cards">
            ${s.home_collection_enabled === false ? '' : html`<label class="option-card"><input type="radio" name="collection" value="home" ${st.collection === 'home' ? 'checked' : ''}>
              <b>${icon('home')} At home</b><span id="home-fee">${homeFree() ? html`<span class="strike">${money(fee)}</span> <span class="free-tag">FREE</span>` : money(fee)}</span></label>`}
            <label class="option-card"><input type="radio" name="collection" value="lab" ${st.collection === 'lab' ? 'checked' : ''}>
              <b>${icon('pin')} Visit the lab</b><span>Walk in at your slot</span></label>
          </div>
          <div id="address-box" ${st.collection === 'home' ? '' : 'hidden'}>
            <div class="field" style="margin-top:16px"><label for="c-addr">Full address</label>
              <textarea id="c-addr" name="address" rows="3" autocomplete="street-address" placeholder="House / flat, street, area, landmark, PIN…">${me.address || ''}</textarea></div>
            <label class="check"><input type="checkbox" name="save_address" ${me.address ? '' : 'checked'}> Save as my address</label>
            <div class="row loc-row"><button type="button" class="btn btn-ghost btn-sm" data-locate>${icon('pin')} Use my current location</button>
              <span class="small muted" id="loc-status" aria-live="polite">Google or OpenStreetMap is asked for the address.</span></div>
          </div>
          ${labs.length > 1 ? html`<fieldset class="field lab-pick" style="margin:18px 0 0"><legend class="label" id="lab-legend">${st.collection === 'home' ? 'Which lab is nearest to you?' : 'Which lab will you visit?'}</legend>
            <div class="option-cards">${labs.map((l) => html`<label class="option-card"><input type="radio" name="lab" value="${l.id}" ${st.lab === l.id ? 'checked' : ''}>
              <b>${l.name}</b><span>${l.address}</span></label>`)}</div></fieldset>` : ''}
          <p class="small muted" id="lab-address" ${st.collection === 'lab' ? '' : 'hidden'} style="margin:14px 0 0">${icon('pin')} <span id="lab-address-text">${labAddr()}</span>
            · <a href="${labMapLink(labOf())}" id="lab-map-link" target="_blank" rel="noopener">Open in Maps</a></p>
        </section>

        <section class="card card-pad" aria-labelledby="h-when">
          <h2 class="step-title" id="h-when"><span class="step-no">${no()}</span>Preferred time</h2>
          <p class="small muted step-hint">Taking a sample takes about 5 minutes. Pick the time that suits you best.</p>
          <div class="date-strip" role="radiogroup" aria-label="Date">${dateChips()}</div>
          <div id="slot-box">${slotGrid()}</div>
          ${lineItems().some(needsFasting) ? html`<div class="notice notice-warn" style="margin-top:14px">${icon('drop')} Some tests need <b>8–12 hours of fasting</b> (water is fine). An early-morning slot is easiest.</div>`
            : rxMode ? html`<p class="small muted" style="margin:14px 0 0">${icon('drop')} If the prescription says fasting (often for sugar or lipid tests), pick an early-morning slot. We’ll tell you on the call.</p>` : ''}
        </section>

        <section class="card card-pad" aria-labelledby="h-extra">
          <h2 class="step-title" id="h-extra"><span class="step-no">${no()}</span>Anything else? <span class="muted small">(optional)</span></h2>
          ${rxMode ? '' : html`<div class="field"><label for="c-rx">Doctor’s prescription</label>
            <input id="c-rx" name="prescription" type="file" accept="image/*,application/pdf">
            <span class="hint">Photo or PDF, up to 3 MB. Helps us check the right tests.</span>
            <div class="rx-preview" id="c-rx-preview" aria-live="polite" hidden></div></div>`}
          <div class="field" style="margin-bottom:0"><label for="c-notes">Notes for the lab</label><textarea id="c-notes" name="notes" rows="2" placeholder="e.g. ring the bell twice, elderly patient…"></textarea></div>
        </section>
      </div>

      <aside class="card card-pad sticky-side">
        <h2 class="side-title">Your order</h2>
        ${rxMode ? html`<ol class="rx-next small">
            <li>We read your prescription.</li>
            <li>We call you on the number above with the tests and the price.</li>
            <li>We collect the sample at your time. Pay at the visit.</li></ol>
          ${cartItems().length ? html`<p class="small muted" style="margin:0 0 12px">The tests in your cart stay there for another booking.</p>` : ''}`
        : html`<ul class="mini-lines">${cartItems().map((it) => html`<li><span>${it.name}</span></li>`)}</ul>
          <div id="co-summary"></div>`}
        <label class="check consent"><input type="checkbox" name="consent" required> <span>I agree to the lab using these details and health information to do the tests and give the report, as the <a href="#/privacy" target="_blank">Privacy policy</a> says. If this is for someone else, I have their permission.</span></label>
        <label class="check consent" id="co-guardian" hidden><input type="checkbox" name="guardian"> <span>The patient is under 18. I’m their parent or legal guardian and I agree for them.</span></label>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${rxMode ? 'Send prescription and book' : 'Confirm booking'}</button>
        <p class="small muted center" style="margin-top:10px">${icon('shield')} Pay at visit · Free cancellation before collection</p>
        <p class="small muted center">By booking you accept the <a href="#/terms" target="_blank">Terms</a>.</p>
        ${rxMode ? html`<a class="btn btn-ghost btn-block" href="#/tests" style="margin-top:8px">Choose the tests yourself instead</a>` : html`<a class="btn btn-ghost btn-block" href="#/cart" style="margin-top:8px">Edit cart</a>`}
      </aside>
    </form>
  </div>`);

  const form = $('#checkout', root);
  const err = $('#co-error', root);
  const drawSummary = () => {
    if (rxMode) return;
    const t = totals();
    const was = $('#co-summary .total .num', root)?.textContent;
    render($('#co-summary', root), html`${store.coupon && !t.couponMessage ? html`<p class="small" style="margin:0 0 6px">${icon('tag')} Coupon <b>${store.coupon.coupon_code}</b></p>` : ''}
      ${t.couponMessage ? html`<p class="field-error">${t.couponMessage} <button type="button" class="link-btn" data-drop-coupon>Remove coupon</button></p>` : ''}
      ${orderSummary(t, s, { collection: st.collection })}`);
    const now = $('#co-summary .total .num', root);
    if (was && now && now.textContent !== was) swapFx(now); // home ↔ lab changes the total
  };
  // the chosen prescription, shown back so the patient can see it is the right, readable file
  let rxUrl = null;
  const drawRx = (file) => {
    const box = $('#c-rx-preview', root); if (!box) return;
    if (rxUrl) { URL.revokeObjectURL(rxUrl); rxUrl = null; }
    if (!file) { box.hidden = true; render(box, ''); return; }
    const isImg = file.type.startsWith('image/') && !/heic|heif/i.test(file.type);
    if (isImg) rxUrl = URL.createObjectURL(file);
    render(box, html`${isImg ? html`<img src="${rxUrl}" alt="Your prescription" width="64" height="64">` : html`<span class="rx-doc" aria-hidden="true">${icon('file')}</span>`}
      <span><b>${file.name}</b><small>${file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1048576).toFixed(1)} MB`} · ready to send</small></span>`);
    box.hidden = false; enterFx(box);
  };
  const drawSlots = () => render($('#slot-box', root), slotGrid());
  drawSummary();

  form.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'patient') { st.patient = t.value; render($('#patient-fields', root), patientFields()); enterFx($('#patient-fields', root)); }
    if (t.name === 'collection') {
      st.collection = t.value;
      $('#address-box', root).hidden = st.collection !== 'home';
      $('#lab-address', root).hidden = st.collection !== 'lab';
      enterFx($(st.collection === 'home' ? '#address-box' : '#lab-address', root));
      const lg = $('#lab-legend', root); if (lg) lg.textContent = st.collection === 'home' ? 'Which lab is nearest to you?' : 'Which lab will you visit?';
      drawSlots(); drawSummary();
    }
    if (t.name === 'lab') {
      st.lab = t.value;
      $('#lab-address-text', root).textContent = labAddr();
      $('#lab-map-link', root).href = labMapLink(labOf());
    }
    if (t.name === 'date') {
      st.date = t.value;
      // the old day's times wait, dimmed and still, until this day's free places are back
      const box = $('#slot-box', root); box.classList.add('is-saving'); box.setAttribute('aria-busy', 'true');
      const asked = st.date;
      const counts = await api.slotCounts(asked).catch(() => ({}));
      if (asked !== st.date) return; // another day was picked meanwhile
      st.counts = counts;
      box.classList.remove('is-saving'); box.removeAttribute('aria-busy');
      drawSlots(); swapFx($('#slot-box', root), { blur: false, duration: 150 }); // the new day's slots, not a flash
    }
    if (t.name === 'slot') st.slot = t.value;
    if (t.name === 'prescription') {
      if (t.files[0] && t.files[0].size > 3 * 1024 * 1024) { t.value = ''; toast('Please choose a file under 3 MB', 'error'); }
      drawRx(t.files[0]);
    }
  });
  // a patient under 18 needs a parent or guardian's agreement too
  const patientAge = () => (st.patient === 'self' || st.patient === 'new' ? form.elements.age?.value ?? '' : family.find((x) => x.id === st.patient)?.age);
  const drawGuardian = () => { const on = st.patient !== 'self' && isChild(patientAge()); $('#co-guardian', root).hidden = !on; if (!on) form.elements.guardian.checked = false; };
  form.addEventListener('change', drawGuardian);
  form.addEventListener('input', (e) => { e.target.removeAttribute('aria-invalid'); if (e.target.name === 'age') drawGuardian(); });
  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-locate]')) {
      const out = $('#loc-status', root);
      if (!navigator.geolocation) { out.textContent = 'Location isn’t available on this device. The address is enough.'; return; }
      const btn = e.target.closest('[data-locate]');
      out.textContent = 'Finding you…'; btn.disabled = true;
      navigator.geolocation.getCurrentPosition(
        async (p) => {
          st.loc = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) };
          const map = `https://www.google.com/maps?q=${st.loc.lat},${st.loc.lng}`;
          out.textContent = 'Location found. Looking up the address…';
          const addr = form.elements.address;
          const { text: place, from } = await placeName(st.loc, String(s.google_api_key || '').trim()).catch(() => ({ text: '', from: '' }));
          btn.disabled = false;
          if (place && !addr.value.trim()) { addr.value = place; addr.removeAttribute('aria-invalid'); }
          else if (place && !addr.value.includes(place)) { addr.value = `${addr.value.trim()}\n${place}`; }
          render(out, html`✓ Location added${place ? '. Add your house or flat number above if it’s missing' : ''}. <a href="${map}" target="_blank" rel="noopener">Check it on the map</a>${from ? html`. Address: <span translate="no">${from}</span>` : ''}`);
          if (!place && !addr.value.trim()) { render(out, html`✓ Location added. <a href="${map}" target="_blank" rel="noopener">Check it on the map</a>. Please also type your address above.`); addr.focus(); }
        },
        (err) => {
          btn.disabled = false; st.loc = null;
          out.textContent = err && err.code === 1
            ? 'Location is blocked for this site. Allow it in your browser’s site settings, or just type the address.'
            : 'Couldn’t get your location (turn on GPS and try again). The address is enough.';
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
      return;
    }
    if (e.target.closest('[data-drop-coupon]')) { setCoupon(null); err.hidden = true; drawSummary(); }
  });

  const fail = (msg, field) => {
    err.textContent = msg; err.hidden = false;
    const el = field && form.elements[field];
    if (el && el.setAttribute) { el.setAttribute('aria-invalid', 'true'); el.focus({ preventScroll: true }); }
    (el && el.scrollIntoView ? el : err).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const f = form.elements;
    const val = (n) => (f[n]?.value || '').trim();

    // ---- validate ----
    let patient;
    if (st.patient === 'self') patient = { name: me.name, age: Number(val('age')), gender: val('gender'), fam: null };
    else if (st.patient === 'new') patient = { name: val('patient_name'), age: Number(val('age')), gender: val('gender'), fam: null };
    else { const m = family.find((x) => x.id === st.patient); patient = { name: m.name, age: m.age, gender: m.gender, fam: m.id }; }
    if (st.patient === 'new' && patient.name.length < 2) return fail('Please enter the patient’s name.', 'patient_name');
    if (st.patient !== 'self' && st.patient !== 'new') { /* saved member: already complete */ }
    else {
      if (!(patient.age >= 0 && patient.age <= 120) || val('age') === '') return fail('Please enter the patient’s age.', 'age');
      if (!patient.gender) return fail('Please select the patient’s gender.', 'gender');
    }
    if (st.patient === 'self' && isChild(patient.age)) return fail('Under 18? Please ask a parent or guardian to book for you from their account, or call us.', 'age');
    if (!validPhone(val('phone'))) return fail('Please enter a valid 10-digit mobile number.', 'phone');
    if (st.collection === 'home' && val('address').length < 10) return fail('Please enter the full address for home collection.', 'address');
    if (rxMode && !f.prescription?.files?.[0]) return fail('Please add a photo or PDF of the prescription.', 'prescription');
    if (!st.slot) return fail('Please choose a time slot.', null);
    const t = totals();
    if (t.couponMessage) return fail(t.couponMessage, null);
    const guardian = isChild(patient.age);
    if (!f.consent.checked) return fail('Please tick the box to agree to how we use these details.', 'consent');
    if (guardian && !f.guardian.checked) { drawGuardian(); return fail('The patient is under 18. Please tick the box if you’re their parent or legal guardian.', 'guardian'); }

    const btn = form.querySelector('[type=submit]');
    busy(btn, true, 'Booking…');
    try {
      // ---- side effects: profile, family, prescription ----
      if (st.patient === 'self' && (patient.gender !== me.gender)) {
        store.profile = await api.updateProfile({ gender: patient.gender });
      }
      if (st.collection === 'home' && f.save_address?.checked && val('address') !== (me.address || '')) {
        store.profile = await api.updateProfile({ address: val('address') });
      }
      // a retry (e.g. after "slot is full") must not save the member or upload the file twice
      if (st.patient === 'new' && f.save_family?.checked) {
        st.savedFam = await api.saveFamily({ ...(st.savedFam ? { id: st.savedFam.id } : {}), name: patient.name, relation: val('relation'), gender: patient.gender, age: patient.age });
        patient.fam = st.savedFam?.id || null;
      }
      const rx = f.prescription?.files?.[0];
      if (rx && st.rxFile !== rx) { busy(btn, true, 'Uploading prescription…'); st.rxPath = await api.uploadPrescription(rx); st.rxFile = rx; busy(btn, true, 'Booking…'); }
      const prescription_path = rx ? st.rxPath : null;

      if (!st.consented) { await api.recordConsent({ purpose: 'booking', policy_version: POLICY_VERSION, guardian, patient_name: patient.name }); st.consented = true; }
      const booking = await api.createBooking({
        patient_name: patient.name, patient_age: patient.age, patient_gender: patient.gender, family_member_id: patient.fam,
        phone: normalizePhone(val('phone')), collection_type: st.collection,
        address: st.collection === 'home' ? val('address') : '',
        lab_id: labs.length ? st.lab : '',
        ...(st.collection === 'home' && st.loc ? { lat: st.loc.lat, lng: st.loc.lng } : {}),
        slot_date: st.date, slot_time: st.slot,
        items: t.lines, subtotal: t.subtotal, offer_discount: t.offerDiscount,
        coupon_code: rxMode ? null : store.coupon?.coupon_code || null, coupon_discount: t.couponDiscount,
        home_charge: t.homeCharge, total: t.total,
        notes: val('notes'), prescription_path,
        ...(store.profile?.role === 'admin' ? { user_id: me.id, source: 'online' } : {}),
      });
      if (!rxMode) clearCart();
      notify();
      go(`#/booked/${booking.id}`);
    } catch (ex) {
      busy(btn, false);
      // a slot may have filled up while the customer was filling the form
      if (/slot is full/i.test(ex.message)) { st.counts = await api.slotCounts(st.date).catch(() => st.counts); drawSlots(); }
      fail(ex.message, null);
    }
  });
  return () => { if (rxUrl) URL.revokeObjectURL(rxUrl); };
}
