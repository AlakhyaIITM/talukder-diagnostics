// Admin: lab settings — details, home collection & booking rules, invoice note, testimonials.
import { html, render, $, money, toast, busy, formData, validPhone, normalizePhone, confirmBox } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store, notify } from '../../store.js';
import { setTitle } from '../../nav.js';
import { shell } from './shared.js';
import { labsOf, parsePin } from '../../labs.js';
import { httpsUrl } from '../../reviews.js';
import { legalMissing } from '../../legal.js';
import { resizeImage, MAX_PHOTOS } from '../../photos.js';
import { loadGoogleReviews } from '../../google-reviews.js';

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
      ${k.endsWith('_url') ? html`<input id="lb-${k}-${i}" data-l="${i}" data-k="${k}" value="${labs[i][k] || ''}" autocomplete="off" type="url" inputmode="url" placeholder="https://…">`
        : html`<input id="lb-${k}-${i}" data-l="${i}" data-k="${k}" value="${labs[i][k] || ''}" autocomplete="off">`}${hint ? html`<span class="hint">${hint}</span>` : ''}</div>`;
  // what a lab still lacks, shown on its summary line
  const labChecks = (l) => [['pin', 'Map pin'], ['review_url', 'Review link'], ['place_url', 'Maps page']].map(([k, t]) => { const ok = !!String(l[k] || '').trim(); return html`<span class="set-chip" data-ok="${ok ? 'yes' : 'no'}">${ok ? icon('check') : ''}${t}<span class="sr-only">${ok ? ' added' : ' missing'}</span></span>`; });
  const drawLabs = () => render($('#st-labs', root), html`${labs.map((l, i) => html`<details class="lab-edit" data-lab-row="${l.id}" open>
      <summary><span class="lab-edit-name"><b>${l.name || 'New lab'}</b><span class="sub">${l.address || 'Add the address'}</span></span><span class="lab-edit-chips">${labChecks(l)}</span>${icon('chevron')}</summary>
      <div class="lab-edit-body"><div class="field-row">${labField(i, 'name', 'Lab name (place)')}${labField(i, 'timings', 'Opening hours')}</div>
      ${labField(i, 'address', 'Address')}
      ${labField(i, 'map_query', 'Map search text', 'The name and address as Google Maps knows them, e.g. “TALUKDER’S DIAGNOSTICS, Main Road, Babupara, Falakata”. The map on the contact page shows this.')}
      ${labField(i, 'pin', 'Map pin (exact location)', 'For directions and collectors’ routes. Paste the lab’s Google Maps link, or its numbers: in Google Maps, press and hold (or right-click) the lab’s door and copy the two numbers shown, e.g. 26.52107, 89.20096.')}
      ${labField(i, 'review_url', 'Google review link', 'From your Google Business Profile: “Ask for reviews” → copy the link. When set, “Rate us on Google” buttons appear on the site.')}
      ${labField(i, 'place_url', 'Google Maps page link', 'Open the lab on Google Maps → Share → copy the link. Optional.')}
      ${labs.length > 1 ? html`<button type="button" class="btn btn-ghost btn-sm danger-text" data-del-l="${i}">${icon('trash')} Remove this lab</button>` : ''}</div></details>`)}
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

  const SECTIONS = [['lab', 'Details'], ['labs', 'Labs'], ['booking', 'Booking'], ['google', 'Google'], ['testimonials', 'Testimonials'], ['photos', 'Photos'], ['reports', 'Reports'], ['legal', 'Legal'], ...(s.partner ? [['partner', 'Partner lab']] : [])];
  const head = (id, title, text) => html`<header class="set-head"><h2 id="sh-${id}">${title}</h2>${text ? html`<p>${text}</p>` : ''}</header>`;
  const hasKey = !!String(s.google_api_key || '').trim();

  render(root, shell('settings', 'Settings', html`<div class="settings">
    <nav class="set-index no-print" aria-label="Settings sections">${SECTIONS.map(([id, t]) => html`<a href="#set-${id}" data-jump="${id}">${t}</a>`)}</nav>
    <form id="settings-form" class="settings-list" novalidate>
    <div class="form-error" id="st-error" role="alert" hidden></div>

    <section class="card card-pad set-sec" id="set-lab" aria-labelledby="sh-lab">${head('lab', 'Lab details', 'Your name and contact numbers, as patients see them across the site.')}
      ${field('lab_name', 'Lab name', { required: true })}
      ${field('tagline', 'Tagline (home page)', { textarea: true })}
      <div class="field-row">${field('phone', 'Phone', { type: 'tel', inputmode: 'numeric', required: true })}${field('phone2', 'Second phone (optional)', { type: 'tel', inputmode: 'numeric' })}</div>
      <div class="field-row">${field('whatsapp', 'WhatsApp number', { type: 'tel', inputmode: 'numeric', required: true })}${field('email', 'Email', { type: 'email' })}</div>
      <div class="field-row">${field('years', 'Years of service', { type: 'number', min: 0 })}${field('happy_patients', 'Happy patients (e.g. 2500+)', { hint: 'The commas are put in for you.' })}</div>
    </section>

    <section class="card card-pad set-sec" id="set-labs" aria-labelledby="sh-labs">${head('labs', 'Our labs', 'Each lab gets its own map and directions on the contact page, and customers choose one when booking.')}
      <div id="st-labs" class="stack"></div></section>

    <section class="card card-pad set-sec" id="set-booking" aria-labelledby="sh-booking">${head('booking', 'Home collection & booking', 'What a home visit costs, and when patients can book.')}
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

    <section class="card card-pad set-sec" id="set-google" aria-labelledby="sh-google">${head('google', 'Google', `One key from Google Maps Platform turns on two things: the ${labsOf(s)[0]?.name || 'main'} lab’s Google reviews on the home page, and the landmark and area in “Use my current location” at booking.`)}
      <p class="g-state" id="g-state" data-on="${hasKey}">${hasKey ? html`${icon('check')} A key is saved. Use <b>Test key</b> to check Google accepts it.` : 'Not set up yet: the home page shows your typed testimonials, and addresses come from OpenStreetMap.'}</p>
      ${field('google_api_key', 'Google Maps API key', { hint: 'Starts with AIza. Leave empty to turn Google off.' })}
      ${field('google_place_id', 'Google Place ID', { hint: 'Which Google listing the reviews come from. Found from the lab’s map search text when empty.' })}
      <div class="row g-test"><button type="button" class="btn btn-outline btn-sm" data-g-test>${icon('check')} Test key</button><span class="small" id="g-test-out" role="status" aria-live="polite"></span></div>
      <details class="how-to"><summary>How to get a key</summary><ol>
        <li>Go to <b>console.cloud.google.com</b> in the project with billing, open <b>APIs &amp; Services → Library</b> and enable <b>Places API (New)</b>.</li>
        <li>In <b>Credentials</b>, choose <b>Create credentials → API key</b>.</li>
        <li>Edit the key. Under <b>Websites</b> add <code>${location.origin}/*</code>. Under <b>API restrictions</b> choose only <b>Places API (New)</b>. Save.</li>
        <li>Paste the key above, press <b>Save settings</b>, wait about 5 minutes, then press <b>Test key</b>.</li></ol></details>
    </section>

    <section class="card card-pad set-sec" id="set-testimonials" aria-labelledby="sh-testimonials">${head('testimonials', 'Testimonials', 'Your own patient quotes, with their permission. Shown when Google reviews aren’t set up or can’t load; the section is hidden when there are none.')}<div id="st-testi" class="stack"></div></section>

    <section class="card card-pad set-sec" id="set-photos" aria-labelledby="sh-photos">${head('photos', 'Lab photos', 'Shown on the home page under “Inside our labs”: the lab front, reception, collection room. Photos are made smaller before upload and saved as soon as you add them.')}
      <div id="st-photos"></div></section>

    <section class="card card-pad set-sec" id="set-reports" aria-labelledby="sh-reports">${head('reports', 'Reports & invoices', 'Printed on every report and bill.')}
      <div class="field-row">${field('pathologist', 'Pathologist (signs reports)')}${field('reg_no', 'Registration number')}</div>
      ${field('accreditation', 'Quality line (footer)')}
      ${field('invoice_note', 'Invoice footer note', { textarea: true })}
    </section>

    <section class="card card-pad set-sec" id="set-legal" aria-labelledby="sh-legal">${head('legal', 'Legal & complaints', 'Shown on the Privacy policy, Terms and Complaints pages. Indian law asks a lab’s website to show these.')}
      ${legalMissing(s).length ? html`<p class="notice notice-warn">Still needed: ${legalMissing(s).join(', ')}.</p>` : ''}
      ${field('legal_name', 'Legal name of the business or owner', { hint: 'As on the trade licence, e.g. “Proprietor: full name”.' })}
      <div class="field-row">${field('grievance_name', 'Grievance Officer’s name')}${field('grievance_role', 'Their position', { hint: 'e.g. Grievance Officer, Manager' })}</div>
      <div class="field-row">${field('grievance_phone', 'Their phone', { type: 'tel', inputmode: 'numeric', hint: 'Empty: the lab’s phone is shown.' })}${field('grievance_email', 'Their email', { type: 'email', hint: 'Empty: the lab’s email is shown.' })}</div>
      ${field('record_years', 'Years you keep test and bill records', { type: 'number', inputmode: 'numeric', min: 1, hint: 'Ask the owner or a lawyer. Empty: “as long as the law and our accounts require”.' })}
    </section>

    ${s.partner ? html`<section class="card card-pad set-sec" id="set-partner" aria-labelledby="sh-partner">${head('partner', 'Partner lab', `Specialised tests sent to ${s.partner.name} (you are their franchise): their published figures and accreditations, linked to their website.`)}
      <label class="check"><input type="checkbox" name="partner_show" ${s.partner.show !== false ? 'checked' : ''}> Show the ${s.partner.name} section on the home page</label>
    </section>` : ''}

    <div class="save-bar"><span class="muted small dirty-note" id="st-dirty" aria-live="polite"></span><button class="btn btn-primary" type="submit">Save settings</button></div>
  </form></div>`));
  drawTestimonials();
  drawLabs();
  drawPhotos();

  // the section links: smooth jump (instant with reduced motion), and the one on screen is marked
  const index = $('.set-index', root);
  index.addEventListener('click', (e) => {
    const a = e.target.closest('[data-jump]'); if (!a) return;
    e.preventDefault();
    const sec = $(`#set-${a.dataset.jump}`, root);
    sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    sec.querySelector('h2')?.setAttribute('tabindex', '-1'); sec.querySelector('h2')?.focus({ preventScroll: true });
  });
  const mark = (id) => index.querySelectorAll('[data-jump]').forEach((a) => {
    const on = a.dataset.jump === id;
    if (on) { a.setAttribute('aria-current', 'true'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } else a.removeAttribute('aria-current');
  });
  mark('lab');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => { const v = es.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (v) mark(v.target.id.slice(4)); },
      { rootMargin: '-20% 0px -70% 0px' });
    root.querySelectorAll('.set-sec').forEach((x) => io.observe(x));
  }

  // Test key: asks Google with what is typed now (saved or not) and says what it answered
  root.querySelector('[data-g-test]').addEventListener('click', async (e) => {
    const out = $('#g-test-out', root); const btn = e.currentTarget;
    const key = form.elements.google_api_key.value.trim();
    out.removeAttribute('data-state');
    if (!key) { out.dataset.state = 'error'; out.textContent = 'Paste the key first.'; form.elements.google_api_key.focus(); return; }
    busy(btn, true, 'Asking Google…'); out.textContent = '';
    try {
      const g = await loadGoogleReviews({ ...store.settings, labs, google_api_key: key, google_place_id: form.elements.google_place_id.value.trim() });
      out.dataset.state = 'ok';
      out.textContent = `✓ Google accepts the key: ${g.rating ? `${g.rating.toFixed(1)} ★ from ${g.count.toLocaleString('en-IN')} reviews` : 'the listing has no rating yet'}${g.reviews.length ? `, ${g.reviews.length} shown on the home page` : ''}.${key !== String(store.settings.google_api_key || '') ? ' Press Save settings to use it.' : ''}`;
    } catch (ex) {
      out.dataset.state = 'error';
      const st = ex.status;
      out.textContent = st === 403 ? `Google refused the key from this website. In Google Cloud, check the key’s Websites list has ${location.origin}/* and that Places API (New) is enabled and ticked for the key.${ex.reason ? ` Google said: ${ex.reason}` : ''}`
        : st === 400 ? `Google says the key isn’t valid. Copy it again from Credentials.${ex.reason ? ` (${ex.reason})` : ''}`
          : st === 429 ? 'The daily limit for this key is used up. It resets tomorrow, or raise it under Quotas in Google Cloud.'
            : /not found/i.test(ex.message) ? 'The key works, but Google couldn’t find the lab. Fill in the Google Place ID.'
              : `Couldn’t reach Google: ${ex.message}`;
    }
    busy(btn, false);
  });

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
    const l = e.target.dataset.l;
    if (l !== undefined) {
      labs[l][e.target.dataset.k] = e.target.value;
      const sum = root.querySelectorAll('.lab-edit > summary')[l]; // the summary line follows the typing
      if (sum) { sum.querySelector('b').textContent = labs[l].name || 'New lab'; sum.querySelector('.sub').textContent = labs[l].address || 'Add the address'; render(sum.querySelector('.lab-edit-chips'), html`${labChecks(labs[l])}`); }
    }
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
    if (d.grievance_phone && !validPhone(d.grievance_phone)) return bad('Please enter a valid 10-digit phone number for the Grievance Officer, or leave it empty.', 'grievance_phone');
    if (d.grievance_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.grievance_email)) return bad('Please enter a valid email for the Grievance Officer, or leave it empty.', 'grievance_email');
    const slots = d.slots.split('\n').map((x) => x.trim()).filter(Boolean);
    if (!slots.length) return bad('Please add at least one time slot.', 'slots');
    if (d.free_rule === 'above' && !(d.free_above > 0)) return bad('Enter the order amount above which collection is free.', 'free_above');
    const cleanLabs = labs.map((l) => ({ ...l, name: (l.name || '').trim(), address: (l.address || '').trim(), map_query: (l.map_query || '').trim(), timings: (l.timings || '').trim(),
      review_url: (l.review_url || '').trim(), place_url: (l.place_url || '').trim(), pin: (l.pin || '').trim() }));
    const labError = (i, k, msg) => { err.textContent = msg; err.hidden = false; const el = $(`#lb-${k}-${i}`, root); const card = el?.closest('details'); if (card) card.open = true; el?.setAttribute('aria-invalid', 'true'); el?.focus(); };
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
      legal_name: d.legal_name, grievance_name: d.grievance_name, grievance_role: d.grievance_role, grievance_phone: d.grievance_phone ? normalizePhone(d.grievance_phone) : '', grievance_email: d.grievance_email, record_years: d.record_years || '',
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
