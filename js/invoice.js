// Invoice helpers shared by the admin and customer pages.
import { html, money, fmtDate, todayISO, addDays } from './ui.js';
import { paidOf, dueOf, unpaidOf } from './pricing.js';

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`;
}
function belowThousand(n) {
  const h = Math.floor(n / 100), r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? belowHundred(r) : ''].filter(Boolean).join(' ');
}

/** Whole number in words with Indian grouping (thousand, lakh, crore). */
export function numberInWords(n) {
  n = Math.floor(Math.abs(Number(n) || 0));
  if (n === 0) return 'Zero';
  const parts = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${numberInWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return parts.join(' ');
}

/** "Rupees One Thousand Two Hundred and Fifty Paise Only" style, as printed on Indian bills. */
export function rupeesInWords(amount) {
  const v = Math.round((Number(amount) || 0) * 100);
  const rupees = Math.floor(v / 100), paise = v % 100;
  return `Rupees ${numberInWords(rupees)}${paise ? ` and ${belowHundred(paise)} Paise` : ''} Only`;
}

export const PAYMENT_MODES = ['Cash', 'UPI', 'Card', 'Bank transfer'];

/** Default note for a new payment: an advance at the blood draw, the balance at report pickup. */
export function paymentNote(inv, amount) {
  const earlier = (inv?.payments || []).length;
  const due = inv ? dueOf(inv) : 0;
  if (!earlier) return Number(amount) < due ? 'Advance at blood draw' : '';
  return Number(amount) >= due ? 'Balance at report pickup' : 'Part payment';
}

/** "Paid by UPI" · "Paid ₹500 · balance ₹700" · "To be paid" */
export function payLine(inv) {
  if (inv.payment_status === 'paid') return `Paid${inv.payment_mode && (inv.payments || []).length <= 1 ? ` by ${inv.payment_mode}` : ''}`;
  if (paidOf(inv) > 0) return `Paid ${money(paidOf(inv))} · balance ${money(dueOf(inv))}`;
  return 'To be paid';
}

/**
 * Reports are handed over only when the bill is fully paid: why an upload is blocked, or '' when it can go ahead.
 * The database enforces the same rule (report_needs_payment trigger).
 */
export function reportBlock(inv) {
  if (!inv) return 'Create the invoice and collect the full payment before uploading the report.';
  if (inv.payment_status === 'paid') return '';
  if (inv.written_off) return `Closed as unpaid (${money(unpaidOf(inv))} written off). Reopen the booking if the patient comes back and pays.`;
  return `Collect the balance of ${money(unpaidOf(inv))} before uploading the report.`;
}

/** A booking is completed only by uploading its report, which needs the bill fully paid. '' when allowed. */
export function completeBlock(b, inv) {
  return reportBlock(inv) || (b.report_path ? '' : 'Upload the report to complete the booking.');
}

/** Status pill: Paid · Part paid ₹x of ₹y · Not paid. Customers see a written-off bill simply as unpaid. */
export function payBadge(inv, customer = false) {
  if (inv.written_off && inv.payment_status !== 'paid') {
    return customer ? html`<span class="badge st-pending">Unpaid · ${money(unpaidOf(inv))}</span>` : html`<span class="badge st-ghosted">Written off · ${money(unpaidOf(inv))} unpaid</span>`;
  }
  if (inv.payment_status === 'paid') return html`<span class="badge st-completed">Paid${inv.payment_mode && (inv.payments || []).length <= 1 ? ` · ${inv.payment_mode}` : ''}</span>`;
  if (paidOf(inv) > 0) return html`<span class="badge st-confirmed">Part paid · ${money(dueOf(inv))} due</span>`;
  return html`<span class="badge st-pending">Not paid</span>`;
}

/** Each payment as a row: date · mode · note · amount. */
export function paymentRows(inv) {
  const list = inv.payments || [];
  if (!list.length) return '';
  return html`<ul class="pay-list">${list.map((p) => html`<li><span>${fmtDate(p.paid_on)} · ${p.mode}${p.note ? html` · <span class="muted">${p.note}</span>` : ''}</span><span class="num">${money(p.amount)}</span></li>`)}</ul>`;
}

/** Text for sharing an invoice on WhatsApp. */
export function invoiceMessage(inv, settings, link = '') {
  const lines = (inv.items || []).map((l) => `• ${l.name}: ${money(l.final)}`);
  const disc = Number(inv.offer_discount || 0) + Number(inv.coupon_discount || 0) + Number(inv.extra_discount || 0);
  return [
    `Hello ${inv.patient_name},`,
    `Invoice ${inv.invoice_no} from ${settings.lab_name} (${fmtDate(inv.created_at)}):`,
    ...lines,
    disc ? `Discount: −${money(disc)}` : '',
    Number(inv.home_charge) ? `Home collection: ${money(inv.home_charge)}` : '',
    `Total: ${money(inv.total)} · ${payLine(inv)}`,
    link ? `View or download: ${link}` : '',
    'Thank you!',
  ].filter(Boolean).join('\n');
}

/** Date (YYYY-MM-DD) of a timestamp in the lab's time zone, India (UTC+5:30). */
export const labDay = (iso) => new Date(new Date(iso).getTime() + 330 * 60000).toISOString().slice(0, 10);

export const PERIODS = [['month', 'This month'], ['last', 'Last month'], ['30', 'Last 30 days'], ['all', 'All time'], ['custom', 'Dates…']];

/** [from, to] (inclusive, YYYY-MM-DD) for a period key; null = no limit. */
export function periodRange(key, today = todayISO(), from = '', to = '') {
  const month = today.slice(0, 7);
  if (key === 'month') return [`${month}-01`, today];
  if (key === 'last') {
    const [y, m] = month.split('-').map(Number);
    const ly = m === 1 ? y - 1 : y, lm = m === 1 ? 12 : m - 1;
    const last = new Date(Date.UTC(ly, lm, 0)).getUTCDate(); // day 0 of next month = last day of this one
    const mm = String(lm).padStart(2, '0');
    return [`${ly}-${mm}-01`, `${ly}-${mm}-${String(last).padStart(2, '0')}`];
  }
  if (key === '30') return [addDays(today, -29), today];
  if (key === 'custom') return [from || null, to || null];
  return [null, null];
}
