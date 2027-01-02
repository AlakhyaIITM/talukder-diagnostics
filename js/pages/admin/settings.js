// Admin: lab settings — details, home collection & booking rules, invoice note, testimonials.
import { html, render, $, money, toast, busy, formData, validPhone, normalizePhone, confirmBox } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store, notify } from '../../store.js';
import { setTitle } from '../../nav.js';
import { shell } from './shared.js';
import { labsOf, parsePin } from '../../labs.js';
import { httpsUrl } from '../../reviews.js';
import { resizeImage, MAX_PHOTOS } from '../../photos.js';

/** "2500+" or "25,00+" → "2,500+" (Indian grouping); anything that isn't a plain number is kept as typed. */
export const groupDigits = (v) => {
  const m = String(v ?? '').trim().match(/^([0-9][0-9,\s]*)(\+?)$/);
  return m ? `${Number(m[1].replace(/[,\s]/g, '')).toLocaleString('en-IN')}${m[2]}` : String(v ?? '').trim();
};

export default async function settingsPage(root) {
  setTitle('Settings · Admin');
  const s = await api.getSettings();
  const freeRule = s.free_home_collection_above === '' || s.free_home_collection_above == null ? 'never' : Number(s.free_home_collection_above) === 0 ? 'always' : 'above';
  let testimonials = (s.testimonials || []).map((t) => ({ ...t }));
  let labs = labsOf(s).map((l) => ({ ...l, id: l.id === 'main' ? 'main-lab' : l.id }));
  let photos = (s.photos || []).map((p) => ({ ...p }));
  const dirty = () => { $('#st-dirty', root).textContent = 'Unsaved changes'; };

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

  const labField = (i, k, label, hint = '') => html`<div class="field"><label for="lb-${k}-${i}">${label}</label>
      <input id="lb-${k}-${i}" data-l="${i}" data-k="${k}" value="${labs[i][k] || ''}" autocomplete="off" ${k.endsWith('_url') ? 'type="url" inputmode="url" placeholder="https://…"' : ''}>${hint ? html`<span class="hint">${hint}</span>` : ''}</div>`;
  const drawLabs = () => render($('#st-labs', root), html`${labs.map((l, i) => html`<div class="testi-edit" data-lab-row="${l.id}">
      <div class="field-row">${labField(i, 'name', 'Lab name (place)')}${labField(i, 'timings', 'Opening hours')}</div>
      ${labField(i, 'address', 'Address')}
      ${labField(i, 'map_query', 'Map search text', 'The name and address as Google Maps knows them, e.g. “TALUKDER’S DIAGNOSTICS, Main Road, Babupara, Falakata”. The map on the contact page shows this.')}
      ${labField(i, 'pin', 'Map pin (exact location)', 'For directions and collectors’ routes. Paste the lab’s Google Maps link, or its numbers: in Google Maps, press and hold (or right-click) the lab’s door and copy the two numbers shown, e.g. 26.52107, 89.20096.')}
      ${labField(i, 'review_url', 'Google review link', 'From your Google Business Profile: “Ask for reviews” → copy the link. When set, “Rate us on Google” buttons appear on the site.')}
      ${labField(i, 'place_url', 'Google Maps page link', 'Open the lab on Google Maps → Share → copy the link. Optional.')}
      ${labs.length > 1 ? html`<button type="button" class="btn btn-ghost btn-sm danger-text" data-del-l="${i}">${icon('trash')} Remove this lab</button>` : ''}</div>`)}
    <button type="button" class="btn btn-outline btn-sm" data-add-l>${icon('plus')} Add a lab</button>`);

  // Photos save on their own, straight away: they are files, not form fields
  const drawPhotos = () => render($('#st-photos', root), html`${photos.length ? html`<ul class="photo-edit" role="list">${photos.map((p, i) => html`<li>
      <img src="${p.url}" alt="" width="160" height="120" loading="lazy">
      <div class="photo-edit-body">
        <div class="field"><label for="ph-c-${i}">Caption</label><input id="ph-c-${i}" data-p="${i}" data-k="caption" value="${p.caption || ''}" maxlength="80" placeholder="e.g. Our Falakata lab" autocomplete="off"></div>
        ${labs.length > 1 ? html`<div class="field"><label for="ph-l-${i}">Lab</label><select id="ph-l-${i}" data-p="${i}" data-k="lab_id"><option value="">Any</option>${labsOf(store.settings).map((l) => html`<option value="${l.id}" ${p.lab_id === l.id ? 'selected' : ''}>${l.name}</option>`)}</select></div>` : ''}
        <div class="photo-edit-actions">
          <button type="button" class="icon-btn" data-ph-move="${i}" data-dir="-1" aria-label="Move photo ${i + 1} earlier" ${i === 0 ? 'disabled' : ''}>${icon('chevron')}</button>
          <button type="button" class="icon-btn" data-ph-move="${i}" data-dir="1" aria-label="Move photo ${i + 1} later" ${i === photos.length - 1 ? 'disabled' : ''}>${icon('chevron')}</button>
          <button type="button" class="btn btn-ghost btn-sm danger-text" data-ph-del="${i}">${icon('trash')} Remove</button>
        </div></div></li>`)}</ul>`
      : html`<p class="notice">No photos yet, so the home page shows sample pictures marked “Illustration”. Add real photos of your labs to replace them.</p>`}
    <div class="photo-add">
      <input type="file" id="st-photo-file" accept="image/jpeg,image/png,image/webp" multiple hidden>
      <button type="button" class="btn btn-outline btn-sm" data-ph-add ${photos.length >= MAX_PHOTOS ? 'disabled' : ''}>${icon('plus')} Add photos</button>
      <span class="hint" id="st-photo-status" aria-live="polite">${photos.length}/${MAX_PHOTOS} photos</span></div>`);
  const savePhotos = async (msg) => {
    try { store.settings = await api.saveSettings({ photos }); notify(); if (msg) toast(msg); }
    catch (ex) { toast(ex.message, 'error'); }
  };

  render(root, shell('settings', 'Settings', html`<form id="settings-form" class="settings-grid" novalidate>
    <div class="form-error" id="st-error" role="alert" hidden></div>
    <section class="card card-pad"><h2 class="side-title">Lab details</h2>
      ${field('lab_name', 'Lab name', { required: true })}
      ${field('tagline', 'Tagline (home page)', { textarea: true })}
      <div class="field-row">${field('phone', 'Phone', { type: 'tel', inputmode: 'numeric', required: true })}${field('phone2', 'Second phone (optional)', { type: 'tel', inputmode: 'numeric' })}</div>
      ${field('whatsapp', 'WhatsApp number', { type: 'tel', inputmode: 'numeric', required: true })}
      ${field('email', 'Email', { type: 'email' })}
    </section>

    <section class="card card-pad"><h2 class="side-title">Our labs</h2>
      <p class="small muted" style="margin-top:0">Each lab gets its own map and directions on the contact page, and customers choose one when booking.</p>
      <div id="st-labs" class="stack"></div></section>

    <section class="card card-pad" aria-labelledby="st-photos-h"><h2 class="side-title" id="st-photos-h">Lab photos</h2>
      <p class="small muted" style="margin-top:0">Shown on the home page under “Inside our labs”. Use your own photos: the lab front, reception, collection room. Photos are made smaller before upload and are saved as soon as you add them.</p>
      <div id="st-photos"></div></section>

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
      <div class="field-row">${field('years', 'Years of service', { type: 'number', min: 0 })}${field('happy_patients', 'Happy patients (e.g. 2500+)', { hint: 'The commas are put in for you.' })}</div>
    </section>

    ${s.partner ? html`<section class="card card-pad"><h2 class="side-title">Partner lab</h2>
      <label class="check"><input type="checkbox" name="partner_show" ${s.partner.show !== false ? 'checked' : ''}> Show the ${s.partner.name} section on the home page</label>
      <span class="hint">Specialised tests sent to ${s.partner.name} (you are their franchise): their published figures and accreditations, linked to their website.</span>
    </section>` : ''}

    <section class="card card-pad"><h2 class="side-title">Google reviews</h2>
      <p class="hint" style="margin-top:0">Shows the ${labsOf(s)[0]?.name || 'main'} lab’s Google rating and latest reviews on the home page, straight from Google. Needs a free Google Maps Platform key (see the setup guide).</p>
      ${field('google_api_key', 'Google Maps API key', { hint: 'Restrict it to your website’s address and to the Places API (New). Leave empty to turn Google reviews off.' })}
      ${field('google_place_id', 'Google Place ID (optional)', { hint: 'Only if the wrong place shows: found by the lab’s map search text otherwise.' })}
    </section>

    <section class="card card-pad"><h2 class="side-title">Testimonials</h2><p class="hint">Your own patient quotes, with their permission. Shown when Google reviews aren’t set up or can’t load; the section is hidden when there are none.</p><div id="st-testi" class="stack"></div></section>

    <div class="save-bar"><span class="muted small" id="st-dirty" aria-live="polite"></span><button class="btn btn-primary" type="submit">Save settings</button></div>
  </form>`));
  drawTestimonials();
  drawLabs();
  drawPhotos();

  const photoBox = $('#st-photos', root);
  photoBox.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ph-add]')) { $('#st-photo-file', root).click(); return; }
    const mv = e.target.closest('[data-ph-move]');
    if (mv) {
      const i = Number(mv.dataset.phMove); const j = i + Number(mv.dataset.dir);
      [photos[i], photos[j]] = [photos[j], photos[i]]; drawPhotos();
      photoBox.querySelector(`[data-ph-move="${j}"][data-dir="${mv.dataset.dir}"]:not([disabled])`)?.focus() || photoBox.querySelector(`[data-ph-move="${j}"]:not([disabled])`)?.focus();
      await savePhotos('Photo order saved'); return;
    }
    const del = e.target.closest('[data-ph-del]');
    if (del) {
      if (!(await confirmBox('Remove this photo from the website?', { okText: 'Remove', danger: true }))) return;
      const [p] = photos.splice(Number(del.dataset.phDel), 1); drawPhotos();
      await savePhotos('Photo removed');
      api.deleteSitePhoto(p.path).catch(() => {}); // the file itself; the site no longer shows it either way
    }
  });
  photoBox.addEventListener('change', async (e) => {
    if (e.target.id === 'st-photo-file') {
      const files = [...e.target.files].slice(0, MAX_PHOTOS - photos.length); e.target.value = '';
      const status = $('#st-photo-status', root); const btn = photoBox.querySelector('[data-ph-add]');
      let added = 0;
      for (const [n, f] of files.entries()) {
        status.textContent = `Uploading ${n + 1} of ${files.length}…`; btn.disabled = true;
        try {
          const blob = await resizeImage(f);
          const up = await api.uploadSitePhoto(blob);
          photos.push({ url: up.url, path: up.path, caption: '', lab_id: '' }); added++;
          await api.saveSettings({ photos });
        } catch (ex) { toast(`${f.name}: ${ex.message}`, 'error'); }
      }
      store.settings = { ...store.settings, photos }; notify();
      drawPhotos();
      if (added) toast(added === 1 ? 'Photo added. Add a caption below.' : `${added} photos added`);
      return;
    }
    const i = e.target.dataset.p;
    if (i !== undefined) { photos[i][e.target.dataset.k] = e.target.value.trim(); await savePhotos('Photo saved'); }
  });

  const form = $('#settings-form', root);
  const err = $('#st-error', root);
  form.addEventListener('input', (e) => {
    if (e.target.closest('#st-photos')) return; // saved on its own
    e.target.removeAttribute('aria-invalid');
    $('#st-dirty', root).textContent = 'Unsaved changes';
    const i = e.target.dataset.t; if (i !== undefined) testimonials[i][e.target.dataset.k] = e.target.dataset.k === 'rating' ? Number(e.target.value) : e.target.value;
    const l = e.target.dataset.l; if (l !== undefined) labs[l][e.target.dataset.k] = e.target.value;
  });
  form.addEventListener('change', (e) => { if (e.target.closest('#st-photos')) return; const i = e.target.dataset.t; if (i !== undefined) testimonials[i][e.target.dataset.k] = e.target.dataset.k === 'rating' ? Number(e.target.value) : e.target.value; });
  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-add-t]')) { testimonials.push({ name: '', text: '', rating: 5 }); drawTestimonials(); $('#st-dirty', root).textContent = 'Unsaved changes'; }
    if (e.target.closest('[data-add-l]')) { labs.push({ id: '', name: '', address: '', map_query: '', pin: '', timings: labs[0]?.timings || '', review_url: '', place_url: '' }); drawLabs(); dirty(); }
    const delL = e.target.closest('[data-del-l]');
    if (delL) confirmBox('Remove this lab? Old bookings keep their history, but customers can no longer choose it.', { okText: 'Remove', danger: true }).then((ok) => { if (ok) { labs.splice(Number(delL.dataset.delL), 1); drawLabs(); dirty(); } });
    const del = e.target.closest('[data-del-t]'); if (del) { testimonials.splice(Number(del.dataset.delT), 1); drawTestimonials(); $('#st-dirty', root).textContent = 'Unsaved changes'; }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const d = formData(form);
    const bad = (msg, n) => { err.textContent = msg; err.hidden = false; err.scrollIntoView({ block: 'center' }); if (n) { form.elements[n].setAttribute('aria-invalid', 'true'); form.elements[n].focus({ preventScroll: true }); } };
    if (!d.lab_name) return bad('Please enter the lab name.', 'lab_name');
    if (!validPhone(d.phone)) return bad('Please enter a valid 10-digit phone number.', 'phone');
    if (d.phone2 && !validPhone(d.phone2)) return bad('Please enter a valid 10-digit second phone number, or leave it empty.', 'phone2');
    if (!validPhone(d.whatsapp)) return bad('Please enter a valid 10-digit WhatsApp number.', 'whatsapp');
    d.email = (d.email || '').trim();
    if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) return bad('Please enter a valid email address, or leave it empty.', 'email');
    const slots = d.slots.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!slots.length) return bad('Please add at least one time slot.', 'slots');
    if (d.free_rule === 'above' && !(d.free_above > 0)) return bad('Enter the order amount above which collection is free.', 'free_above');
    const cleanLabs = labs.map((l) => ({ ...l, name: (l.name || '').trim(), address: (l.address || '').trim(), map_query: (l.map_query || '').trim(), timings: (l.timings || '').trim(),
      review_url: (l.review_url || '').trim(), place_url: (l.place_url || '').trim(), pin: (l.pin || '').trim() }));
    const labError = (i, k, msg) => { err.textContent = msg; err.hidden = false; const el = $(`#lb-${k}-${i}`, root); el?.setAttribute('aria-invalid', 'true'); el?.focus(); };
    const badLab = cleanLabs.findIndex((l) => !l.name || !l.address);
    if (badLab >= 0) return labError(badLab, cleanLabs[badLab].name ? 'address' : 'name', 'Each lab needs a name and an address.');
    for (const [i, l] of cleanLabs.entries()) {
      if (l.pin && !parsePin(l.pin)) return labError(i, 'pin', 'The map pin should be two numbers like 26.52107, 89.20096, or a Google Maps link to the lab.');
      l.pin = l.pin ? parsePin(l.pin).replace(',', ', ') : '';
      for (const k of ['review_url', 'place_url']) {
        if (l[k] && !httpsUrl(l[k])) return labError(i, k, 'Links must be full web addresses starting with https://');
        l[k] = l[k] ? httpsUrl(l[k]) : '';
      }
    }
    const used = new Set();
    for (const l of cleanLabs) {
      if (!l.id) { const base = l.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'lab'; let id = base, n = 2; while (cleanLabs.some((x) => x.id === id) || used.has(id)) id = `${base}-${n++}`; l.id = id; }
      if (used.has(l.id)) return bad('Two labs have the same name. Please make them different.');
      used.add(l.id);
    }
    if (!(d.booking_days_ahead >= 1)) return bad('Customers must be able to book at least 1 day ahead.', 'booking_days_ahead');
    const patch = {
      lab_name: d.lab_name, tagline: d.tagline, phone: normalizePhone(d.phone), phone2: d.phone2 ? normalizePhone(d.phone2) : '', whatsapp: normalizePhone(d.whatsapp), email: d.email,
      labs: cleanLabs,
      // first lab kept in the old single-lab fields too, for anything that still reads them
      address: cleanLabs[0].address, map_query: cleanLabs[0].map_query || cleanLabs[0].address, timings: cleanLabs[0].timings,
      home_collection_enabled: d.home_collection_enabled, home_collection_fee: Math.max(0, Math.round(d.home_collection_fee || 0)),
      free_home_collection_above: d.free_rule === 'always' ? 0 : d.free_rule === 'above' ? Math.round(d.free_above) : '',
      slots, slot_capacity: Math.max(0, Math.round(d.slot_capacity || 0)), booking_days_ahead: Math.round(d.booking_days_ahead),
      pathologist: d.pathologist, reg_no: d.reg_no, accreditation: d.accreditation, invoice_note: d.invoice_note,
      years: d.years, happy_patients: groupDigits(d.happy_patients),
      google_api_key: String(d.google_api_key || '').trim(), google_place_id: String(d.google_place_id || '').trim(),
      ...(store.settings.partner ? { partner: { ...store.settings.partner, show: !!d.partner_show } } : {}),
      testimonials: testimonials.filter((t) => (t.name || '').trim() && (t.text || '').trim()).map((t) => ({ name: t.name.trim(), text: t.text.trim(), rating: Number(t.rating) || 5 })),
    };
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
    try {
      store.settings = await api.saveSettings(patch);
      labs = labsOf(store.settings).map((l) => ({ ...l })); drawLabs();
      notify();
      $('#st-dirty', root).textContent = '';
      toast('Settings saved');
    } catch (ex) { bad(ex.message); }
    busy(btn, false);
  });
}
