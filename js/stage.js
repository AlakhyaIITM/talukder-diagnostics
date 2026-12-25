// The journey of a booking, in one place: which step it is at and what the one button does.
// Every admin screen (Today, the booking page) asks stageOf() instead of working it out itself.
//
//   Confirm → Sample taken → [Set the tests] → Take payment → Upload report → Send on WhatsApp → done
//
// There is no "Create invoice" step: the bill is made from the booking the first time money is taken
// or the report is uploaded (see ensureInvoice in pages/admin/actions.js).
import { money, todayISO, addDays } from './ui.js';
import { paidOf, dueOf } from './pricing.js';
import { rxOnly } from './items.js';
import { labDay } from './invoice.js';

/** The queue tabs, in the order the work happens. */
export const STAGES = [
  ['confirm', 'Confirm'],
  ['collect', 'Collect'],
  ['set_tests', 'Set tests'],
  ['pay', 'Take payment'],
  ['upload', 'Upload'],
  ['send', 'Send'],
];

export const CLOSED = ['cancelled', 'no_show', 'ghosted'];
const NOT_PAID = 'Not paid';

/** Money a collector took at the home visit and recorded on their phone (not yet on a bill). */
export function collectorPaid(b) {
  const amt = Number(b.amount_collected) || 0;
  return amt > 0 && b.collected_mode && b.collected_mode !== NOT_PAID ? amt : 0;
}

/** The first payment for a new bill: what the collector took at the visit, if anything. */
export function collectorPayment(b, total) {
  const amt = Math.min(collectorPaid(b), Number(total) || 0);
  if (!(amt > 0)) return [];
  return [{ amount: Math.round(amt * 100) / 100, mode: b.collected_mode, paid_on: b.collected_at ? labDay(b.collected_at) : todayISO(), note: 'Paid at the blood draw' }];
}

/** Total, paid and due, from the bill if there is one, otherwise from the booking (and the collector's cash). */
export function billOf(b, inv) {
  if (inv) return { total: Number(inv.total) || 0, paid: paidOf(inv), due: dueOf(inv), invoiced: true };
  const total = Number(b.total) || 0;
  const paid = Math.min(total, collectorPaid(b));
  return { total, paid, due: Math.max(0, Math.round((total - paid) * 100) / 100), invoiced: false };
}

/**
 * Where a booking is, and its one next step.
 * key: confirm | collect | set_tests | pay | upload | send | done | closed
 * label: the button text ('' when nothing is left to do); late: the visit day has passed.
 */
export function stageOf(b, inv, today = todayISO()) {
  const late = !!b.slot_date && b.slot_date < today;
  if (CLOSED.includes(b.status)) return { key: 'closed', label: ['no_show', 'ghosted'].includes(b.status) ? 'Reopen…' : 'Restore', late: false };
  if (b.status === 'pending') return { key: 'confirm', label: 'Confirm…', late };
  if (b.status === 'confirmed') return { key: 'collect', label: 'Sample taken…', late };
  if (b.status === 'sample_collected') {
    if (rxOnly(b) && !inv) return { key: 'set_tests', label: 'Set the tests', hint: 'Booked with a prescription', late: false };
    const bill = billOf(b, inv);
    if (bill.due > 0) return { key: 'pay', label: `Take ${money(bill.due)}`, hint: bill.paid > 0 ? `${money(bill.paid)} paid` : 'Report waits for payment', due: bill.due, late: false };
    return { key: 'upload', label: 'Upload report', late: false };
  }
  // completed (a report is uploaded): tell the patient once; older reports before this existed count as told
  if (!b.report_sent_at && b.report_uploaded_at && labDay(b.report_uploaded_at) >= addDays(today, -7)) return { key: 'send', label: 'Send on WhatsApp', late: false };
  return { key: 'done', label: '', late: false };
}
