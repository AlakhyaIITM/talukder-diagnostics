// "Confirm booking": one look at the booking before it's confirmed, with who will take the sample
// (me, a phlebotomist, who then sees it in their app, or a pharmacy collection point) and the
// Referred by picker (customers don't choose it; the lab sets it here, or adds a new referrer on the spot).
import { html, money, toast, busy, modal } from '../../ui.js';
import { api } from '../../api/index.js';
import { testNames } from '../../items.js';
import { referrerOptions, wireReferrerField, readReferrer } from '../../referrals.js';
import { referrerForm } from './referrals.js';
import { statusPatch, whenText } from './shared.js';
import { SAMPLE_POINT_KINDS } from '../../money.js';

/** Who takes the sample: 'me', 'staff:<id>' (a phlebotomist) or 'partner:<id>' (a pharmacy). */
export const takerOf = (b) => (b.sample_partner_id ? `partner:${b.sample_partner_id}` : b.collector_id ? `staff:${b.collector_id}` : 'me');
export function takerOptions(current, phlebs, points) {
  return html`<option value="me" ${current === 'me' ? 'selected' : ''}>Me</option>
    ${phlebs.length ? html`<optgroup label="Phlebotomists">${phlebs.map((c) => html`<option value="staff:${c.id}" ${current === `staff:${c.id}` ? 'selected' : ''}>${c.name}</option>`)}</optgroup>` : ''}
    ${points.length ? html`<optgroup label="Pharmacy collection points">${points.map((r) => html`<option value="partner:${r.id}" ${current === `partner:${r.id}` ? 'selected' : ''}>${r.name}</option>`)}</optgroup>` : ''}`;
}
/** The booking fields for a choice from takerOptions(). */
export function takerPatch(b, value) {
  const [k, id] = String(value || 'me').split(':');
  const collector = k === 'staff' ? id : null;
  return { collector_id: collector, sample_partner_id: k === 'partner' ? id : null, ...(collector !== b.collector_id ? { route_order: null } : {}) };
}

/** Resolves to the updated booking, or null if closed without confirming. */
export async function confirmDialog(b) {
  const [allRefs, phlebs] = await Promise.all([api.listReferrers().catch(() => []), api.listCollectors().catch(() => [])]);
  const referrers = allRefs.filter((r) => r.active !== false || r.id === b.referrer_id);
  const points = allRefs.filter((r) => SAMPLE_POINT_KINDS.includes(r.kind) && (r.active !== false || r.id === b.sample_partner_id));
  const taker = takerOf(b);
  const typed = !b.referrer_id && b.referred_by ? b.referred_by : '';
  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>Confirm booking</h2>
      <p class="muted small" style="margin-top:-6px"><span translate="no">${b.booking_no}</span> · ${b.source === 'walkin' ? 'Walk-in / phone' : 'Online'}</p>
      <dl class="detail-facts confirm-facts">
        <div><dt>Patient</dt><dd><b>${b.patient_name}</b> · +91 ${b.phone}</dd></div>
        <div><dt>${b.collection_type === 'home' ? 'Home collection' : 'Lab visit'}</dt><dd>${whenText(b)}</dd></div>
        <div><dt>Tests</dt><dd>${[].concat(testNames(b, { staff: true })).join(', ')}</dd></div>
        <div><dt>Total</dt><dd class="num">${money(b.total)}</dd></div>
      </dl>
      <form id="confirm-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="cf-taker">Who will take the sample?</label>
          <select id="cf-taker" class="input" name="taker">${takerOptions(taker, phlebs, points)}</select>
          <p class="hint">${phlebs.length ? 'A phlebotomist sees this visit in their app.' : html`Add phlebotomists under <a href="#/admin/routes">Home visits</a>.`}</p></div>
        <div class="field"><label for="cf-ref">Referred by</label>
          <select id="cf-ref" class="input" name="referrer_choice" data-referrer-select>${referrerOptions(referrers, b.referrer_id || '', { canAdd: true })}</select>
          <p class="hint">Ask who sent them if you don’t know. It counts for that doctor or pharmacy in Referrals.</p></div>
        <div class="field" data-referrer-other hidden><label for="cf-ref-name">Who referred the patient?</label>
          <input id="cf-ref-name" name="referred_by" autocomplete="off" placeholder="Name…" value="${typed}"></div>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Not now</button>
          <button class="btn btn-primary" type="submit">Confirm booking</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#confirm-form');
    const sel = form.elements.referrer_choice;
    if (typed) { sel.value = 'other'; form.querySelector('[data-referrer-other]').hidden = false; }
    // a typed name ("Dr Ghosh") prefills the new referrer
    const prefill = () => { const t = form.elements.referred_by.value.trim() || typed; return t ? { name: t, kind: /^dr\b/i.test(t) ? 'doctor' : 'pharmacy' } : {}; };
    wireReferrerField(form, { referrers, add: () => referrerForm(prefill()) });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ref = readReferrer(form, referrers);
      const same = (ref.referrer_id || null) === (b.referrer_id || null) && (ref.referrer_id || ref.referred_by === (b.referred_by || ''));
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Confirming…');
      try {
        const who = form.elements.taker.value;
        saved = await api.updateBooking(b.id, { ...statusPatch(b, 'confirmed'), ...(same ? {} : ref), ...(who === taker ? {} : takerPatch(b, who)) });
        const name = who.startsWith('staff:') ? phlebs.find((c) => `staff:${c.id}` === who)?.name : who.startsWith('partner:') ? points.find((r) => `partner:${r.id}` === who)?.name : '';
        toast(`Confirmed${name ? ` · ${name} takes the sample` : ''}${saved.referred_by ? ` · referred by ${saved.referred_by}` : ''}`); m.close();
      } catch (ex) { busy(btn, false); const err = form.querySelector('.form-error'); err.textContent = ex.message; err.hidden = false; }
    });
  });
}
