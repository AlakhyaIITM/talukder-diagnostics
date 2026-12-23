// Referrals (doctors, pharmacies, labs) and staff incentives: the "Referred by" picker
// used at checkout and walk-in, and the report maths.
import { html } from './ui.js';

export const KINDS = { doctor: ['Doctor', 'Doctors'], pharmacy: ['Pharmacy', 'Pharmacies'], lab: ['Lab', 'Labs'] };
const OTHER = 'other';

/**
 * "Referred by" picker: the lab's list grouped by kind, plus "Someone else" (type a name).
 * With nobody on the list it is a plain name box. Read it back with readReferrer().
 */
export function referrerField(referrers, { id = 'ref', label = 'Referred by' } = {}) {
  if (!referrers.length) {
    return html`<div class="field"><label for="${id}-name">${label}</label><input id="${id}-name" name="referred_by" autocomplete="off" placeholder="Doctor or pharmacy name…"></div>`;
  }
  const groups = Object.entries(KINDS).map(([k, [, plural]]) => [plural, referrers.filter((r) => (r.kind || 'doctor') === k)]).filter(([, list]) => list.length);
  return html`<div class="field"><label for="${id}">${label}</label>
      <select id="${id}" name="referrer_choice" data-referrer-select>
        <option value="">Nobody / self</option>
        ${groups.map(([plural, list]) => html`<optgroup label="${plural}">${list.map((r) => html`<option value="${r.id}">${r.name}${r.place ? ` · ${r.place}` : ''}</option>`)}</optgroup>`)}
        <option value="${OTHER}">Someone else (type the name)</option>
      </select></div>
    <div class="field" data-referrer-other hidden><label for="${id}-name">Doctor or pharmacy name</label>
      <input id="${id}-name" name="referred_by" autocomplete="off" placeholder="Name…"></div>`;
}

/** Show the name box when "Someone else" is picked. Call once per form. */
export function wireReferrerField(form) {
  form.addEventListener('change', (e) => {
    if (!e.target.matches('[data-referrer-select]')) return;
    const box = form.querySelector('[data-referrer-other]');
    box.hidden = e.target.value !== OTHER;
    if (!box.hidden) box.querySelector('input').focus();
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
 * due = billed × incentive %; paid = payouts whose period is inside [from, to].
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
    const pct = Number(ref.incentive_pct) || 0;
    const due = Math.round((billed * pct) / 100);
    const paid = paidFor(payouts, 'referrer_id', ref.id, from, to);
    const patients = new Set(bs.map((b) => `${b.phone}|${String(b.patient_name || '').trim().toLowerCase()}`)).size;
    return { referrer: ref, bookings: bs.length, patients, billed, unbilled: bs.length - paidInv.length, pct, due, paid, balance: Math.max(0, due - paid) };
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
    totals: { bookings: sum('bookings'), patients: sum('patients'), billed: sum('billed'), due: sum('due'), paid: sum('paid'), balance: sum('balance') },
    usesIncentive: rows.some((r) => r.pct > 0 || r.paid > 0),
  };
}

/**
 * Staff incentives: samples each staff member drew (bookings collected or completed,
 * slot_date in [from, to]) × their ₹ per sample, minus payouts inside the period.
 * byOwner = samples with nobody recorded (the owner drew them: no incentive).
 */
export function staffReport({ staff, bookings, payouts = [], from, to }) {
  const drawn = bookings.filter((b) => DRAWN.includes(b.status) && b.slot_date >= from && b.slot_date <= to);
  const rows = staff.map((p) => {
    const samples = drawn.filter((b) => b.drawn_by === p.id).length;
    const rate = Number(p.incentive_per_sample) || 0;
    const earned = round2(samples * rate);
    const paid = paidFor(payouts, 'staff_id', p.id, from, to);
    return { staff: p, samples, rate, earned, paid, balance: Math.max(0, round2(earned - paid)) };
  }).sort((a, b) => b.samples - a.samples || a.staff.name.localeCompare(b.staff.name));
  const sum = (k) => round2(rows.reduce((s, r) => s + r[k], 0));
  return { rows, byOwner: drawn.filter((b) => !b.drawn_by).length, totals: { samples: sum('samples'), earned: sum('earned'), paid: sum('paid'), balance: sum('balance') } };
}
