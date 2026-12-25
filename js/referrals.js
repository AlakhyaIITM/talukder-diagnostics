// Referrals (doctors, pharmacies, labs, phlebotomists) and staff incentives: the "Referred by"
// picker used by staff (walk-in and the booking page), and the reports. Incentives depend on the lab's profit, so
// nothing is worked out here: the reports count bookings, samples and money billed, and the admin
// records whatever amount they decide to pay.
import { html, reveal } from './ui.js';

export const KINDS = { doctor: ['Doctor', 'Doctors'], pharmacy: ['Pharmacy', 'Pharmacies'], lab: ['Lab', 'Labs'], phlebotomist: ['Phlebotomist', 'Phlebotomists'] };
const OTHER = 'other';

/**
 * "Referred by" picker (staff only: customers don't choose it): the lab's list grouped by kind,
 * "Someone else" (type a name) and, with `canAdd`, "+ Add a new referrer…", which opens the
 * referrer dialog and selects the new one (see wireReferrerField). Read it back with readReferrer().
 */
export function referrerField(referrers, { id = 'ref', label = 'Referred by', canAdd = false } = {}) {
  if (!referrers.length && !canAdd) {
    return html`<div class="field"><label for="${id}-name">${label}</label><input id="${id}-name" name="referred_by" autocomplete="off" placeholder="Doctor or pharmacy name…"></div>`;
  }
  return html`<div class="field"><label for="${id}">${label}</label>
      <select id="${id}" name="referrer_choice" data-referrer-select>${referrerOptions(referrers, '', { canAdd })}</select></div>
    <div class="field" data-referrer-other hidden><label for="${id}-name">Who referred the patient?</label>
      <input id="${id}-name" name="referred_by" autocomplete="off" placeholder="Name…"></div>`;
}

/** The <option>s of a referrer picker; `selected` is a referrer id ('' = nobody). */
export function referrerOptions(referrers, selected = '', { canAdd = false, none = 'Nobody / self', other = true } = {}) {
  const groups = Object.entries(KINDS).map(([k, [, plural]]) => [plural, referrers.filter((r) => (r.kind || 'doctor') === k)]).filter(([, list]) => list.length);
  return html`<option value="" ${selected ? '' : 'selected'}>${none}</option>
    ${groups.map(([plural, list]) => html`<optgroup label="${plural}">${list.map((r) => html`<option value="${r.id}" ${r.id === selected ? 'selected' : ''}>${r.name}${r.place ? ` · ${r.place}` : ''}</option>`)}</optgroup>`)}
    ${other ? html`<option value="${OTHER}">Someone else (type the name)</option>` : ''}
    ${canAdd ? html`<option value="${NEW}">+ Add a new referrer…</option>` : ''}`;
}
export const NEW = 'new';

/**
 * Keep a picker's choice in step: the name box for "Someone else"; for "+ Add a new referrer…",
 * `add()` (the referrer dialog) resolves to the saved referrer, which joins `referrers` and is
 * selected, or to null (cancelled), which puts the previous choice back.
 */
export function wireReferrerField(form, { referrers = [], add = null } = {}) {
  const sel = form.querySelector('[data-referrer-select]');
  if (!sel) return;
  let prev = sel.value;
  sel.addEventListener('change', async () => {
    const box = form.querySelector('[data-referrer-other]');
    if (sel.value === NEW && add) {
      const saved = await add();
      if (saved) {
        referrers.push(saved);
        sel.innerHTML = referrerOptions(referrers, saved.id, { canAdd: true }).s;
      } else sel.value = prev;
      sel.focus();
    }
    reveal(box, sel.value === OTHER);
    if (!box.hidden) box.querySelector('input').focus();
    prev = sel.value;
  });
}

/** { referrer_id, referred_by } from a form that has referrerField(). */
export function readReferrer(form, referrers) {
  const typed = (form.elements.referred_by?.value || '').trim();
  const choice = form.elements.referrer_choice?.value;
  if (choice === undefined || choice === OTHER) return { referrer_id: null, referred_by: typed };
  const r = referrers.find((x) => x.id === choice);
  return r ? { referrer_id: r.id, referred_by: r.name } : { referrer_id: null, referred_by: '' };
}

const SELF = /^(self|none|no|na|n\/a|-)$/i;
const round2 = (n) => Math.round(n * 100) / 100;
const DRAWN = ['sample_collected', 'completed', 'ghosted']; // the blood was drawn either way
const paidFor = (payouts, key, id, from, to) => round2(payouts.filter((p) => p[key] === id && p.period_from >= from && p.period_to <= to).reduce((s, p) => s + Number(p.amount || 0), 0));

/**
 * Referral report for bookings with slot_date in [from, to] (inclusive), optionally one kind only.
 * billed = paid invoices of those bookings, without the home collection charge.
 * paid = payouts whose period is inside [from, to] (amounts the admin decided).
 * unmatched = typed names (nobody on the list), grouped, for the admin to link.
 */
export function referralReport({ referrers, bookings, invoices, payouts = [], from, to, kind = '' }) {
  const inRange = (d) => !!d && d >= from && d <= to;
  const invOf = new Map(invoices.map((i) => [i.booking_id, i]));
  const live = bookings.filter((b) => b.status !== 'cancelled' && inRange(b.slot_date));
  const list = referrers.filter((r) => !kind || (r.kind || 'doctor') === kind);
  const kindOf = new Map(referrers.map((r) => [r.id, r.kind || 'doctor']));

  const rows = list.map((ref) => {
    const bs = live.filter((b) => b.referrer_id === ref.id);
    const paidInv = bs.map((b) => invOf.get(b.id)).filter((i) => i && i.payment_status === 'paid');
    const billed = round2(paidInv.reduce((s, i) => s + Math.max(0, Number(i.total || 0) - Number(i.home_charge || 0)), 0));
    const paid = paidFor(payouts, 'referrer_id', ref.id, from, to);
    const patients = new Set(bs.map((b) => `${b.phone}|${String(b.patient_name || '').trim().toLowerCase()}`)).size;
    return { referrer: ref, bookings: bs.length, patients, billed, unbilled: bs.length - paidInv.length, paid };
  }).filter((r) => r.bookings || r.paid || r.referrer.active)
    .sort((a, b) => b.bookings - a.bookings || a.referrer.name.localeCompare(b.referrer.name));

  const groups = new Map();
  for (const b of live) {
    const name = String(b.referred_by || '').trim();
    if (b.referrer_id || !name || SELF.test(name)) continue;
    const key = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^dr /, ''); // “Dr. K. Ghosh” = “dr k ghosh”
    if (!groups.has(key)) groups.set(key, { name, ids: [] });
    groups.get(key).ids.push(b.id);
  }
  const unmatched = [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || a.name.localeCompare(b.name));

  const sum = (k) => round2(rows.reduce((s, r) => s + r[k], 0));
  const referred = live.filter((b) => b.referrer_id && (!kind || kindOf.get(b.referrer_id) === kind)).length;
  return {
    rows, unmatched, referred, total: live.length,
    totals: { bookings: sum('bookings'), patients: sum('patients'), billed: sum('billed'), paid: sum('paid') },
  };
}

/**
 * Staff incentives: samples each staff member drew (bookings collected, completed or ghosted,
 * slot_date in [from, to]) and the payouts inside the period.
 * byOwner = samples with nobody recorded (the owner drew them: no incentive).
 */
export function staffReport({ staff, bookings, payouts = [], from, to }) {
  const drawn = bookings.filter((b) => DRAWN.includes(b.status) && b.slot_date >= from && b.slot_date <= to);
  const rows = staff.map((p) => {
    const samples = drawn.filter((b) => b.drawn_by === p.id).length;
    const paid = paidFor(payouts, 'staff_id', p.id, from, to);
    return { staff: p, samples, paid };
  }).sort((a, b) => b.samples - a.samples || a.staff.name.localeCompare(b.staff.name));
  const sum = (k) => round2(rows.reduce((s, r) => s + r[k], 0));
  return { rows, byOwner: drawn.filter((b) => !b.drawn_by).length, totals: { samples: sum('samples'), paid: sum('paid') } };
}
