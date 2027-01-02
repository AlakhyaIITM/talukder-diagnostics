// Privacy policy, terms, and complaints: #/privacy, #/terms, #/grievance. Signed-in people can also
// download their data and send a data request or complaint, which the lab answers in Admin → Setup → Requests.
import { html, render, $, toast, busy, formData, fmtDate, fmtPhone, normalizePhone } from '../ui.js';
import { api } from '../api/index.js';
import { store } from '../store.js';
import { setTitle } from '../nav.js';
import { labsOf } from '../labs.js';
import { POLICY_VERSION, REQUEST_KINDS, officerOf, dataAsText } from '../legal.js';

const TABS = [['/privacy', 'Privacy policy'], ['/terms', 'Terms'], ['/grievance', 'Complaints & your data']];
const TITLES = { '/privacy': 'Privacy policy', '/terms': 'Terms of use and cancellation', '/grievance': 'Complaints and your data' };

const business = (s) => html`<dl class="legal-facts">
  <div><dt>Business</dt><dd>${s.lab_name}${s.legal_name ? html`<br>${s.legal_name}` : ''}</dd></div>
  ${labsOf(s).map((l, i) => html`<div><dt>${i ? `${l.name} branch` : 'Main office'}</dt><dd>${l.address}</dd></div>`)}
  ${s.reg_no ? html`<div><dt>Registration</dt><dd>${s.reg_no}</dd></div>` : ''}
  <div><dt>Website</dt><dd>talukdersdiagnostics.in</dd></div></dl>`;

const officer = (s) => {
  const o = officerOf(s);
  return html`<dl class="legal-facts" id="officer">
    <div><dt>${o.role}</dt><dd>${o.name ? html`<b>${o.name}</b>` : s.lab_name}</dd></div>
    ${o.phone ? html`<div><dt>Phone</dt><dd><a href="tel:+91${normalizePhone(o.phone)}">${fmtPhone(o.phone)}</a></dd></div>` : ''}
    ${o.email ? html`<div><dt>Email</dt><dd><a href="mailto:${o.email}">${o.email}</a></dd></div>` : ''}</dl>`;
};

const privacy = (s) => html`
  <p class="legal-lead">This page says what we collect, why, who sees it, and how you stay in control. In short: we use your details to do your tests and give you your report. We don’t sell them, and we don’t use them for adverts from other companies.</p>
  <details class="legal-bn" lang="bn"><summary>বাংলায় সংক্ষেপে</summary><ul>
    <li>আপনার নাম, ফোন নম্বর, বয়স, ঠিকানা, পরীক্ষার তালিকা, প্রেসক্রিপশন ও রিপোর্ট আমরা শুধু আপনার পরীক্ষা করা ও রিপোর্ট দেওয়ার জন্য ব্যবহার করি।</li>
    <li>আমরা আপনার তথ্য বিক্রি করি না।</li>
    <li>আপনি আপনার তথ্যের কপি চাইতে, ভুল ঠিক করাতে, অ্যাকাউন্ট মুছতে বা সম্মতি ফিরিয়ে নিতে পারেন।</li>
    <li>১৮ বছরের কম বয়সীদের জন্য মা, বাবা বা অভিভাবকের সম্মতি লাগবে।</li>
    <li>কোনো অভিযোগ থাকলে নিচে দেওয়া ফোন নম্বর বা ইমেলে জানান।</li></ul></details>
  <h2>Who we are</h2>${business(s)}
  <h2>What we collect and why</h2>
  <div class="legal-table"><table><thead><tr><th scope="col">What</th><th scope="col">Why</th></tr></thead><tbody>
    <tr><td>Name, mobile number, password</td><td>To make your account and contact you about your booking. Your password is stored scrambled, so we can’t read it.</td></tr>
    <tr><td>Age or date of birth, gender</td><td>Normal values in a report depend on them.</td></tr>
    <tr><td>Address, and your location if you share it</td><td>To reach you for a home collection.</td></tr>
    <tr><td>Tests, doctor’s prescription, notes, reports</td><td>To do the right tests and give you the report. This is health information, so we take extra care of it.</td></tr>
    <tr><td>Family members you add</td><td>To book their tests. Add someone only with their permission.</td></tr>
    <tr><td>Bills and payments</td><td>For your receipt and our accounts. We take no card or bank details on this website.</td></tr>
    <tr><td>Email, notification choices (optional)</td><td>To send only the messages you choose.</td></tr></tbody></table></div>
  <h2>Your consent</h2>
  <p>We ask for your consent when you make an account and each time you book. You can withdraw it at any time, as easily as you gave it, on the <a href="#/grievance">Complaints &amp; your data</a> page. Withdrawing doesn’t undo tests already done, and we can’t do a test without the details it needs.</p>
  <h2>Who sees your data</h2>
  <ul><li><b>Our staff</b>, only what their work needs. The person who visits you sees your name, address, phone and the samples to take.</li>
    ${s.partner?.name ? html`<li><b>${s.partner.legal || s.partner.name}</b>, when a specialised test is sent to them.</li>` : ''}
    <li><b>Supabase</b>, which stores our database and files. Its servers for this site are in Ireland, so your data is stored outside India.</li>
    <li><b>Cloudflare</b>, which delivers this website to you.</li>
    <li><b>WhatsApp</b>, when you message us or we send you a message there.</li>
    <li><b>Google Maps or OpenStreetMap</b>, only if you press “Use my current location”. They get the location point, not your name. Maps on our pages also come from Google.</li>
    <li><b>Your browser’s notification service</b>, only if you turn notifications on. Messages don’t name a test or a result.</li>
    <li><b>The government or a court</b>, when the law requires it.</li></ul>
  <h2>Children</h2>
  <p>Anyone under 18 needs a parent or legal guardian to book for them and agree. We don’t track children or show them adverts.</p>
  <h2>How long we keep it</h2>
  <p>We keep test and bill records ${s.record_years ? html`for ${s.record_years} years` : 'for as long as the law and our accounts require'}. Your account stays until you ask us to delete it. After that we keep only the records the law makes us keep.</p>
  <h2>How we protect it</h2>
  <p>The connection is encrypted. The database checks who is asking before it shows anything, so patients see only their own records. Report links stop working after 10 minutes. No system is perfectly safe: if your data is ever exposed, we’ll tell you and the authorities, as the law requires.</p>
  <h2>Cookies</h2>
  <p>We use no advertising or tracking cookies. Your browser keeps your login, your cart and recent searches so the site works. Google may set its own cookies where a Google map is shown.</p>
  <h2>Your rights</h2>
  <p>You can ask for a copy of your data, have it corrected or deleted, withdraw consent, name someone to act for you if you die or can’t act yourself, and complain. <a href="#/grievance">Make a request</a>.</p>
  <h2>Questions and complaints</h2>${officer(s)}
  <p>If we don’t solve it, you can go to the Data Protection Board of India once it takes complaints under the Digital Personal Data Protection Act, 2023.</p>
  <h2>Changes</h2><p>If we change this policy, the new one is shown here with its date. You can ask us to explain it in Bengali, Hindi or another Indian language.</p>`;

const terms = (s) => html`
  <p class="legal-lead">These terms apply when you use this website or book a test with us. They don’t take away any right the law gives you.</p>
  <h2>Who you deal with</h2>${business(s)}
  <h2>Booking</h2>
  <ul><li>Give correct details: a wrong age or gender can make a report misleading.</li><li>A booking is confirmed when we confirm it by phone, WhatsApp or on this site.</li>
    <li>Some tests need a doctor’s prescription. We may ask for it before we take the sample.</li><li>Under 18, a parent or legal guardian must book.</li></ul>
  <h2>Prices and payment</h2>
  <ul><li>Prices are in Indian rupees. You see the full amount, with any home collection charge, before you confirm.</li><li>Nothing is paid online. Pay at the visit by cash, UPI or card, and get a bill.</li>
    <li>If you book with a prescription, we tell you the price before we take the sample.</li><li>Reports can be downloaded when the bill is paid.</li></ul>
  <h2 id="cancel">Cancelling and refunds</h2>
  <ul><li>You can cancel free of charge at any time before the sample is taken.</li><li>Once the sample is taken, the test can’t be cancelled.</li>
    <li>If we can’t test a sample, we’ll ask to take it again at no charge, or return what you paid for that test.</li></ul>
  <h2>Reports</h2>
  <ul><li>A report helps your doctor. It isn’t a diagnosis or treatment advice, so please show it to a doctor.</li><li>Report times are estimates.</li>
    ${s.partner?.name ? html`<li>Some specialised tests are done by ${s.partner.legal || s.partner.name}.</li>` : ''}<li><b>This site isn’t for emergencies.</b> Call 112 or go to the nearest hospital.</li></ul>
  <h2>Your account</h2><p>Keep your password private. Tell us if you think someone else has used your account.</p>
  <h2>Reviews and offers</h2><p>Reviews are shown with the writer’s permission. Each offer shows its own conditions and end date.</p>
  <h2>Website content</h2><p>Please don’t copy this site’s text, pictures or design without permission. Other names, such as Google and WhatsApp, belong to their owners.</p>
  <h2>Complaints and law</h2><p>See <a href="#/grievance">Complaints &amp; your data</a>. Indian law applies. You can also go to a consumer commission or call the National Consumer Helpline on <a href="tel:1915">1915</a>.</p>`;

const grievance = (s) => html`
  <p class="legal-lead">Something wrong, or a question about your data? Tell us. We reply within 48 hours and aim to settle it within one month.</p>
  <h2>Who to contact</h2>${officer(s)}
  ${store.profile ? html`
  <section class="card card-pad" aria-labelledby="rq-h"><h2 id="rq-h">Send a request</h2>
    <form id="rq-form" novalidate><div class="form-error" role="alert" hidden></div>
      <div class="field"><label for="rq-kind">What do you need?</label><select id="rq-kind" name="kind">${Object.entries(REQUEST_KINDS).map(([k, t]) => html`<option value="${k}">${t}</option>`)}</select></div>
      <div class="field"><label for="rq-msg">Details</label><textarea id="rq-msg" name="message" rows="4" maxlength="2000" placeholder="e.g. which booking, what should change…"></textarea></div>
      <button class="btn btn-primary" type="submit">Send request</button></form></section>
  <section class="card card-pad" aria-labelledby="dl-h"><h2 id="dl-h">Download your data now</h2><p class="muted">Your profile, family members, bookings and bills in one text file.</p>
    <button class="btn btn-outline" type="button" data-download>Download my data</button></section>
  <section aria-labelledby="my-h"><h2 id="my-h">Your requests</h2><div id="rq-list"></div></section>`
    : html`<p class="notice">Have an account? <a href="#/login?next=${encodeURIComponent('#/grievance')}">Log in</a> to send a request here and follow it. You can call or email without an account.</p>`}
  <h2>Not satisfied?</h2><p>Call the National Consumer Helpline on <a href="tel:1915">1915</a>.</p>`;

export default async function legalPage(app, { path, query }) {
  const s = store.settings;
  const root = document.createElement('div'); app.append(root);
  setTitle(TITLES[path]);
  render(root, html`<div class="container legal"><header class="page-head"><h1>${TITLES[path]}</h1><p>Last updated ${fmtDate(POLICY_VERSION)}</p>
    <nav class="segmented seg-links" aria-label="Legal">${TABS.map(([p, t]) => html`<a href="#${p}" ${p === path ? html`aria-current="page"` : ''}>${t}</a>`)}</nav></header>
    <div class="legal-body">${{ '/privacy': privacy, '/terms': terms, '/grievance': grievance }[path](s)}</div></div>`);
  const form = $('#rq-form', root);
  if (!form) return;
  if (REQUEST_KINDS[query?.get('kind')]) form.elements.kind.value = query.get('kind');

  const drawList = async () => {
    const list = await api.listMyRequests().catch(() => []);
    render($('#rq-list', root), list.length ? html`<ul class="legal-requests">${list.map((r) => html`<li class="card card-pad"><b>${REQUEST_KINDS[r.kind]}</b> <span class="muted small" translate="no">${r.request_no}</span>
      <p class="small">${r.status === 'done' ? `Closed ${fmtDate(r.closed_at)}` : `Received ${fmtDate(r.created_at)}, being looked at`}</p>${r.reply ? html`<p>${r.reply}</p>` : ''}</li>`)}</ul>` : html`<p class="muted">None yet.</p>`);
  };
  drawList();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('.form-error'); err.hidden = true;
    const d = formData(form);
    if (['correct', 'nominate', 'complaint'].includes(d.kind) && (d.message || '').length < 5) { err.textContent = 'Please add a few details so we can help.'; err.hidden = false; form.elements.message.focus(); return; }
    const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Sending…');
    try { const r = await api.sendRequest({ kind: d.kind, message: d.message || '' }); form.reset(); toast(`Request ${r.request_no} received`); await drawList(); }
    catch (ex) { err.textContent = ex.message; err.hidden = false; }
    busy(btn, false);
  });
  $('[data-download]', root).addEventListener('click', async (e) => {
    const btn = e.currentTarget; busy(btn, true, 'Collecting…');
    try {
      const [family, bookings, invoices, consents] = await Promise.all([api.listFamily(), api.listMyBookings(), api.listMyInvoices(), api.listMyConsents()]);
      const url = URL.createObjectURL(new Blob([dataAsText({ settings: s, profile: store.profile, family, bookings, invoices, consents })], { type: 'text/plain;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = 'my-data.txt'; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (ex) { toast(ex.message, 'error'); }
    busy(btn, false);
  });
}
