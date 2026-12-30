// Price calculation shared by the shop, checkout, admin and invoices.
import { todayISO } from './ui.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function offerIsLive(o, today = todayISO()) {
  if (!o || !o.active) return false;
  if (o.start_date && today < o.start_date) return false;
  if (o.end_date && today > o.end_date) return false;
  return true;
}

function offerAppliesTo(o, item) {
  switch (o.applies_to) {
    case 'tests': return item.type === 'test';
    case 'packages': return item.type === 'package';
    case 'selected': return (o.item_ids || []).includes(item.id);
    default: return true; // 'all'
  }
}

// Discounts are rounded to whole rupees (₹1,999 not ₹1,999.20). Must match calc_discount() in the database.
function discountOn(amount, type, value, max) {
  let d = type === 'percent' ? amount * (Number(value) || 0) / 100 : Number(value) || 0;
  if (max) d = Math.min(d, Number(max));
  d = Math.round(Math.min(Math.max(d, 0), amount) + 1e-9);
  return Math.min(d, amount);
}

/** Auto offers (no coupon code) that are running today. */
export const autoOffers = (offers) => (offers || []).filter((o) => !o.coupon_code && offerIsLive(o));

/** Best automatic price for one item. */
export function priceOf(item, offers) {
  const base = Number(item.price) || 0;
  let best = null, bestDisc = 0;
  for (const o of autoOffers(offers)) {
    if (!offerAppliesTo(o, item)) continue;
    const d = discountOn(base, o.discount_type, o.value, o.max_discount);
    if (d > bestDisc) { bestDisc = d; best = o; }
  }
  const final = r2(base - bestDisc);
  const mrp = Math.max(Number(item.mrp) || 0, base);
  const pctOff = mrp > final ? Math.round((1 - final / mrp) * 100) : 0;
  return { base, final, discount: bestDisc, offer: best, mrp, pctOff };
}

/**
 * Check a coupon against a cart amount. Returns {ok, discount, message}.
 * base: the part of the amount the coupon applies to (its tests / packages / chosen items); same as price_booking().
 */
export function applyCoupon(coupon, amount, base = amount) {
  if (!coupon) return { ok: false, discount: 0, message: 'Invalid coupon' };
  if (!offerIsLive(coupon)) return { ok: false, discount: 0, message: 'This coupon has expired' };
  if (coupon.min_order && amount < coupon.min_order) {
    return { ok: false, discount: 0, message: `Add items worth ₹${coupon.min_order} or more to use this coupon` };
  }
  if (!(base > 0)) return { ok: false, discount: 0, message: 'This coupon doesn’t apply to the tests in your cart' };
  return { ok: true, discount: discountOn(base, coupon.discount_type, coupon.value, coupon.max_discount), message: '' };
}

/**
 * Totals for a cart.
 * items: catalog items; offers: all offers; coupon: offer object or null;
 * settings: lab settings; collection: 'home' | 'lab'
 */
export function cartTotals(items, offers, coupon, settings, collection) {
  const lines = items.map((it) => {
    const p = priceOf(it, offers);
    return { id: it.id, type: it.type, code: it.code, name: it.name, price: p.base, final: p.final, offer: p.offer?.title || null };
  });
  const subtotal = r2(lines.reduce((s, l) => s + l.price, 0));
  const afterOffers = r2(lines.reduce((s, l) => s + l.final, 0));
  const offerDiscount = r2(subtotal - afterOffers);
  const couponBase = coupon ? r2(lines.filter((l) => offerAppliesTo(coupon, l)).reduce((s, l) => s + l.final, 0)) : 0;
  const c = coupon ? applyCoupon(coupon, afterOffers, couponBase) : { ok: false, discount: 0 };
  const couponDiscount = c.ok ? c.discount : 0;
  const afterCoupon = r2(afterOffers - couponDiscount);
  let homeCharge = 0, homeFee = 0;
  if (collection === 'home' && lines.length) {
    homeFee = Number(settings?.home_collection_fee) || 0;
    homeCharge = homeIsFree(settings, afterCoupon) ? 0 : homeFee;
  }
  return {
    lines, subtotal, offerDiscount, couponDiscount,
    couponMessage: coupon && !c.ok ? c.message : '',
    homeCharge,
    homeFee,                       // the normal fee — show it struck out (~~₹100~~ FREE) when homeCharge is 0
    homeWaived: collection === 'home' && homeFee > 0 && homeCharge === 0,
    total: r2(afterCoupon + homeCharge),
  };
}

/**
 * Home collection is free when settings.free_home_collection_above is
 *   0        → always free (shown as ~~₹100~~ FREE)
 *   a number → free when the order (after discounts) reaches it
 *   blank    → never free
 */
export function homeIsFree(settings, amount) {
  const v = settings?.free_home_collection_above;
  if (v === null || v === undefined || v === '') return false;
  return amount >= Number(v);
}

/** Invoice totals: booking amounts + an optional extra discount chosen by the admin. */
export function invoiceTotals({ subtotal, offer_discount, coupon_discount, home_charge, extra_discount_type, extra_discount_value }) {
  const before = Math.max(0, r2((subtotal || 0) - (offer_discount || 0) - (coupon_discount || 0)));
  const extra = extra_discount_value ? discountOn(before, extra_discount_type || 'flat', extra_discount_value) : 0;
  return { extra_discount: extra, total: r2(before - extra + (Number(home_charge) || 0)) };
}

/**
 * Invoice lines → list total and offer discount. Each line has `price` (list price)
 * and `final` (what is charged). A charged price above the list price raises the list price.
 */
export function invoiceLines(items = []) {
  const lines = items.map((l) => {
    const final = Math.max(0, r2(l.final ?? l.price));
    return { ...l, final, price: Math.max(r2(l.price), final) };
  });
  return {
    items: lines,
    subtotal: r2(lines.reduce((s, l) => s + l.price, 0)),
    offer_discount: r2(lines.reduce((s, l) => s + (l.price - l.final), 0)),
  };
}

// ---------------------------------------------------------------------
// Part payments: an invoice keeps a list of payments (advance at the blood
// draw, balance at report pickup…). The database derives amount_paid and
// payment_status from it (sync_invoice_payments); syncPayments does the same
// for demo mode, with the same messages.
// ---------------------------------------------------------------------
/** What has been paid so far (older invoices without a payment list count as fully paid when marked paid). */
export const paidOf = (inv) => r2(inv?.amount_paid ?? (inv?.payment_status === 'paid' ? inv?.total : 0));
/** What is still to be paid. */
export const dueOf = (inv) => (inv?.written_off ? 0 : unpaidOf(inv));
/** Not paid, whether still expected or written off (customer ghosted). */
export const unpaidOf = (inv) => Math.max(0, r2((Number(inv?.total) || 0) - paidOf(inv)));
/** Balance given up on when the customer ghosted. */
export const writtenOffOf = (inv) => (inv?.written_off ? unpaidOf(inv) : 0);
export const PAY_STATUS = { paid: 'Paid', partial: 'Part paid', unpaid: 'Not paid' };

/** Check the payments and set amount_paid, payment_status and payment_mode. Throws like the database does. */
export function syncPayments(inv, today = todayISO()) {
  const list = inv.payments ?? [];
  if (!Array.isArray(list)) throw new Error('Payments must be a list');
  if (list.length > 30) throw new Error('Too many payments on one invoice');
  let paid = 0;
  for (const p of list) {
    const amt = Number(p?.amount);
    if (!(amt > 0) || r2(amt) !== amt) throw new Error('Payment amounts must be more than ₹0');
    if (!p.mode || String(p.mode).length > 20) throw new Error('How was it paid? Choose cash, UPI, card or bank transfer.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.paid_on || '')) throw new Error('Each payment needs a date');
    if (p.paid_on > today) throw new Error('A payment can’t be dated in the future');
    if (String(p.note || '').length > 80) throw new Error('Payment note is too long');
    paid = r2(paid + amt);
  }
  const total = Number(inv.total) || 0;
  if (paid > total + 0.005) throw new Error(`Payments (₹${paid}) add up to more than the bill (₹${total})`);
  inv.payments = list;
  inv.amount_paid = paid;
  inv.payment_status = total <= 0 || paid >= total ? 'paid' : paid > 0 ? 'partial' : 'unpaid';
  inv.payment_mode = list.length ? list[list.length - 1].mode : '';
  return inv;
}
