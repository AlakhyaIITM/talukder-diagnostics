// Admin: lab settings — details, home collection & booking rules, invoice note, testimonials.
import { html, render, $, money, toast, busy, formData, validPhone, normalizePhone } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store, notify } from '../../store.js';
import { setTitle } from '../../nav.js';
import { shell } from './shared.js';

export default async function settingsPage(root) {
  setTitle('Settings · Admin');
  const s = await api.getSettings();
  const freeRule = s.free_home_collection_above === '' || s.free_home_collection_above == null ? 'never' : Number(s.free_home_collection_above) === 0 ? 'always' : 'above';
  let testimonials = (s.testimonials || []).map((t) => ({ ...t }));

  const field = (name, label, opts = {}) => html`<div class="field"><label for="st-${name}">${label}</label>
    ${opts.textarea ? html`<textarea id="st-${name}" name="${name}" rows="${opts.rows || 2}">${s[name] ?? ''}</textarea>`
      : html`<input id="st-${name}" name="${name}" type="${opts.type || 'text'}" value="${s[name] ?? ''}" ${opts.inputmode ? html`inputmode="${opts.inputmode}"` : ''} ${opts.min != null ? html`min="${opts.min}"` : ''} ${opts.required ? 'required' : ''} autocomplete="off">`}
    ${opts.hint ? html`<span class="hint">${opts.hint}</span>` : ''}</div>`;

  const drawTestimonials = () => render($('#st-testi', root), html`${testimonials.map((t, i) => html`<div class="testi-edit">
      <div class="field-row"><div class="field"><label for="tn-${i}">Name</label><input id="tn-${i}" data-t="${i}" data-k="name" value="${t.name || ''}"></div>
        <div class="field"><label for="tr-${i}">Stars</label><select id="tr-${i}" data-t="${i}" data-k="rating">${[5, 4, 3].map((r) => html`<option value="${r}" ${Number(t.rating) === r ? 'selected' : ''}>${'★'.repeat(r)}</option>`)}</select></div></div>
      <div class="field"><label for="tt-${i}">What they said</label><textarea id="tt-${i}" data-t="${i}" data-k="text" rows="2">${t.text || ''}</textarea></div>
      <button type="button" class="btn btn-ghost btn-sm danger-text" data-del-t="${i}">${icon('trash')} Remove</button></div>`)}
    <button type="button" class="btn btn-outline btn-sm" data-add-t>${icon('plus')} Add testimonial</button>`);

  render(root, shell('settings', 'Settings', html`<form id="settings-form" class="settings-grid" novalidate>
    <div class="form-error" id="st-error" role="alert" hidden></div>
    <section class="card card-pad"><h2 class="side-title">Lab details</h2>
      ${field('lab_name', 'Lab name', { required: true })}
      ${field('tagline', 'Tagline (home page)', { textarea: true })}
      <div class="field-row">${field('phone', 'Phone', { type: 'tel', inputmode: 'numeric', required: true })}${field('whatsapp', 'WhatsApp number', { type: 'tel', inputmode: 'numeric', required: true })}</div>
      ${field('email', 'Email', { type: 'email' })}
      ${field('address', 'Address', { textarea: true })}
      ${field('map_query', 'Map search text', { hint: 'What to search on Google Maps for the map on the contact page, e.g. the lab’s name and area.' })}
      ${field('timings', 'Opening hours')}
    </section>

    <section class="card card-pad"><h2 class="side-title">Home collection & booking</h2>
      <label class="check"><input type="checkbox" name="home_collection_enabled" ${s.home_collection_enabled !== false ? 'checked' : ''}> Offer home sample collection</label>
      ${field('home_collection_fee', 'Normal home collection fee (₹)', { type: 'number', inputmode: 'numeric', min: 0, hint: 'Shown struck out when collection is free, e.g. ~~₹100~~ FREE.' })}
      <fieldset class="field radio-group"><legend class="label">When is home collection free?</legend>
        <label class="check"><input type="radio" name="free_rule" value="always" ${freeRule === 'always' ? 'checked' : ''}> Always free</label>
        <label class="check"><input type="radio" name="free_rule" value="above" ${freeRule === 'above' ? 'checked' : ''}> Free for orders from
          <input class="input inline-num" name="free_above" type="number" inputmode="numeric" min="1" value="${freeRule === 'above' ? s.free_home_collection_above : 999}" aria-label="Free from amount in rupees"> ₹</label>
        <label class="check"><input type="radio" name="free_rule" value="never" ${freeRule === 'never' ? 'checked' : ''}> Always charge the fee</label>
      </fieldset>
      <div class="field"><label for="st-slots">Time slots (one per line)</label><textarea id="st-slots" name="slots" rows="6">${(s.slots || []).join('\n')}</textarea>
        <span class="hint">Shown at checkout as preferred times, e.g. “06:30 – 07:30 AM”.</span></div>
      <div class="field-row">
        ${field('slot_capacity', 'Limit per time slot', { type: 'number', inputmode: 'numeric', min: 0, hint: '0 = no limit (recommended: a blood draw takes ~5 minutes).' })}
        ${field('booking_days_ahead', 'Book up to (days ahead)', { type: 'number', inputmode: 'numeric', min: 1 })}
      </div>
    </section>

    <section class="card card-pad"><h2 class="side-title">Reports & invoices</h2>
      ${field('pathologist', 'Pathologist (signs reports)')}
      ${field('reg_no', 'Registration number')}
      ${field('accreditation', 'Quality line (footer)')}
      ${field('invoice_note', 'Invoice footer note', { textarea: true })}
      <div class="field-row">${field('years', 'Years of service', { type: 'number', min: 0 })}${field('happy_patients', 'Happy patients (e.g. 25,000+)')}</div>
    </section>

    <section class="card card-pad"><h2 class="side-title">Testimonials</h2><div id="st-testi" class="stack"></div></section>

    <div class="save-bar"><span class="muted small" id="st-dirty" aria-live="polite"></span><button class="btn btn-primary" type="submit">Save settings</button></div>
  </form>`));
  drawTestimonials();

  const form = $('#settings-form', root);
  const err = $('#st-error', root);
  form.addEventListener('input', (e) => {
    e.target.removeAttribute('aria-invalid');
    $('#st-dirty', root).textContent = 'Unsaved changes';
    const i = e.target.dataset.t; if (i !== undefined) testimonials[i][e.target.dataset.k] = e.target.dataset.k === 'rating' ? Number(e.target.value) : e.target.value;
  });
  form.addEventListener('change', (e) => { const i = e.target.dataset.t; if (i !== undefined) testimonials[i][e.target.dataset.k] = e.target.dataset.k === 'rating' ? Number(e.target.value) : e.target.value; });
  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-add-t]')) { testimonials.push({ name: '', text: '', rating: 5 }); drawTestimonials(); $('#st-dirty', root).textContent = 'Unsaved changes'; }
    const del = e.target.closest('[data-del-t]'); if (del) { testimonials.splice(Number(del.dataset.delT), 1); drawTestimonials(); $('#st-dirty', root).textContent = 'Unsaved changes'; }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const d = formData(form);
    const bad = (msg, n) => { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: 'center' }); if (n) { form.elements[n].setAttribute('aria-invalid', 'true'); form.elements[n].focus({ preventScroll: true }); } };
    if (!d.lab_name) return bad('Please enter the lab name.', 'lab_name');
    if (!validPhone(d.phone)) return bad('Please enter a valid 10-digit phone number.', 'phone');
    if (!validPhone(d.whatsapp)) return bad('Please enter a valid 10-digit WhatsApp number.', 'whatsapp');
    d.email = (d.email || '').trim();
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return bad('Please enter a valid email address, or leave it empty.', 'email');
    const slots = d.slots.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!slots.length) return bad('Please add at least one time slot.', 'slots');
    if (d.free_rule === 'above' && !(d.free_above > 0)) return bad('Enter the order amount above which collection is free.', 'free_above');
    if (!(d.booking_days_ahead >= 1)) return bad('Customers must be able to book at least 1 day ahead.', 'booking_days_ahead');
    const patch = {
      lab_name: d.lab_name, tagline: d.tagline, phone: normalizePhone(d.phone), whatsapp: normalizePhone(d.whatsapp), email: d.email,
      address: d.address, map_query: d.map_query, timings: d.timings,
      home_collection_enabled: d.home_collection_enabled, home_collection_fee: Math.max(0, Math.round(d.home_collection_fee || 0)),
      free_home_collection_above: d.free_rule === 'always' ? 0 : d.free_rule === 'above' ? Math.round(d.free_above) : '',
      slots, slot_capacity: Math.max(0, Math.round(d.slot_capacity || 0)), booking_days_ahead: Math.round(d.booking_days_ahead),
      pathologist: d.pathologist, reg_no: d.reg_no, accreditation: d.accreditation, invoice_note: d.invoice_note,
      years: d.years, happy_patients: d.happy_patients,
      testimonials: testimonials.filter((t) => (t.name || '').trim() && (t.text || '').trim()).map((t) => ({ name: t.name.trim(), text: t.text.trim(), rating: Number(t.rating) || 5 })),
    };
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
    try {
      store.settings = await api.saveSettings(patch);
      notify();
      $('#st-dirty', root).textContent = '';
      toast('Settings saved');
    } catch (ex) { bad(ex.message); }
    busy(btn, false);
  });
}
