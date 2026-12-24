// "Confirm booking": one look at the booking before it's confirmed, with the Referred by picker
// (customers don't choose it; the lab sets it here, or adds a new referrer on the spot).
import { html, money, toast, busy, modal } from '../../ui.js';
import { api } from '../../api/index.js';
import { testNames } from '../../items.js';
import { referrerOptions, wireReferrerField, readReferrer } from '../../referrals.js';
import { referrerForm } from './referrals.js';
import { statusPatch, whenText } from './shared.js';

/** Resolves to the updated booking, or null if closed without confirming. */
export async function confirmDialog(b) {
  const referrers = (await api.listReferrers().catch(() => [])).filter((r) => r.active !== false || r.id === b.referrer_id);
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
        saved = await api.updateBooking(b.id, { ...statusPatch(b, 'confirmed'), ...(same ? {} : ref) });
        toast(`Confirmed${saved.referred_by ? ` · referred by ${saved.referred_by}` : ''}`); m.close();
      } catch (ex) { busy(btn, false); const err = form.querySelector('.form-error'); err.textContent = ex.message; err.hidden = false; }
    });
  });
}
