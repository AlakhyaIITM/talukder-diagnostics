// Money: profit, expenses, rent & salaries, service fees. Pure functions (no API calls), unit-tested.
//
// Profit is cash in minus cash out, by the day the money moved:
//   received (each invoice payment, by paid_on) − expenses (by spent_on, rent and salaries included)
//   − service fees paid (payouts, by paid_on).
// Service fees are only for work done: ₹ per sample drawn (staff, phlebotomists) or collected
// (a pharmacy collection point). Never a % of the bill and never to a doctor (NMC rules).

export const CATEGORIES = [
  ['kits', 'Materials & kits'],
  ['outsourced', 'Sent to another lab'],
  ['rent', 'Rent'],
  ['salaries', 'Salaries'],
  ['utilities', 'Electricity & internet'],
  ['travel', 'Travel & fuel'],
  ['repairs', 'Repairs & equipment'],
  ['other', 'Other'],
];
export const categoryName = (k) => (CATEGORIES.find(([c]) => c === k) || [k, 'Other'])[1];
/** Categories you type in by hand; rent and salaries come from their own tab. */
export const DAY_TO_DAY = CATEGORIES.filter(([k]) => k !== 'rent' && k !== 'salaries');
/** Who a service fee can go to: work the lab pays for. */
export const FEE_KINDS = ['pharmacy', 'phlebotomist'];
/** Who can be picked as taking a sample without a login: pharmacy collection points. Phlebotomists have accounts. */
export const SAMPLE_POINT_KINDS = ['pharmacy'];
export const DRAWN = ['sample_collected', 'completed', 'ghosted']; // the sample was taken either way

const round2 = (n) => Math.round(n * 100) / 100;
const inRange = (d, from, to) => !!d && d >= from && d <= to;
const sum = (list, f) => round2(list.reduce((s, x) => s + Number(f(x) || 0), 0));

/** Payments received in [from, to], from every invoice (by the day each payment came in). */
export function receivedIn(invoices, from, to) {
  return sum(invoices.flatMap((i) => i.payments || []).filter((p) => inRange(p.paid_on, from, to)), (p) => p.amount);
}

export function profitFor({ invoices = [], expenses = [], payouts = [], from, to }) {
  const spent = expenses.filter((e) => inRange(e.spent_on, from, to));
  const fixed = spent.filter((e) => e.category === 'rent' || e.category === 'salaries');
  const received = receivedIn(invoices, from, to);
  const dayToDay = sum(spent.filter((e) => !fixed.includes(e)), (e) => e.amount);
  const rentSalaries = sum(fixed, (e) => e.amount);
  const fees = sum(payouts.filter((p) => inRange(p.paid_on, from, to)), (p) => p.amount);
  return { received, expenses: dayToDay, rentSalaries, fees, profit: round2(received - dayToDay - rentSalaries - fees) };
}

/** [{ key, name, total, count }] for expenses in [from, to], biggest first. */
export function categoryTotals(expenses, from, to) {
  const spent = expenses.filter((e) => inRange(e.spent_on, from, to));
  return CATEGORIES.map(([key, name]) => {
    const list = spent.filter((e) => e.category === key);
    return { key, name, total: sum(list, (e) => e.amount), count: list.length };
  }).filter((r) => r.count).sort((a, b) => b.total - a.total);
}

/** '2026-12-17' → '2026-12-01' */
export const monthOf = (dateISO) => `${String(dateISO).slice(0, 7)}-01`;
/** First day of the month n months after `month` (negative for before). */
export function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`;
}
export const lastDayOf = (month) => { const [y, m] = month.split('-').map(Number); return `${month.slice(0, 8)}${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`; };

/**
 * Rent and salary lines for one month: what's been paid towards each (advances add up), what's
 * left, and whether it's overdue (past its due day, or a past month, with something left).
 */
export function recurringMonth(lines, expenses, month, today) {
  const due = (l) => `${month.slice(0, 8)}${String(l.due_day || 1).padStart(2, '0')}`;
  return lines.filter((l) => l.active || expenses.some((e) => e.recurring_id === l.id && e.for_month === month)).map((line) => {
    const payments = expenses.filter((e) => e.recurring_id === line.id && e.for_month === month).sort((a, b) => a.spent_on.localeCompare(b.spent_on));
    const paid = sum(payments, (e) => e.amount);
    const left = Math.max(0, round2(Number(line.amount) - paid));
    return { line, payments, paid, left, dueOn: due(line), overdue: left > 0 && line.active && today > due(line) };
  }).sort((a, b) => (a.line.kind === b.line.kind ? a.line.name.localeCompare(b.line.name) : a.line.kind === 'rent' ? -1 : 1));
}

/**
 * Service fees for a period: for each phlebotomist (an account) and each pharmacy collection point,
 * the samples they took and the fee the admin typed for each booking (bookings.sample_fee, typed in
 * the costs window after the report: it differs per booking). due = earned − paid, never below 0.
 *   staff: phlebotomists, samples with drawn_by = them
 *   partners: pharmacy collection points (and older phlebotomist records), samples with sample_partner_id = them
 * `unpriced` counts samples whose fee hasn't been typed yet.
 */
export function feesReport({ staff = [], referrers = [], bookings = [], payouts = [], from, to }) {
  const taken = bookings.filter((b) => DRAWN.includes(b.status) && inRange(b.slot_date, from, to));
  const paidTo = (key, id) => sum(payouts.filter((p) => p[key] === id && p.period_from >= from && p.period_to <= to), (p) => p.amount);
  const row = (who, list, paid) => {
    const earned = sum(list, (b) => b.sample_fee);
    return { ...who, samples: list.length, unpriced: list.filter((b) => b.sample_fee == null).length, earned, paid, due: Math.max(0, round2(earned - paid)) };
  };
  const staffRows = staff.map((p) => row({ type: 'staff', key: 'staff_id', id: p.id, name: p.name, person: p },
    taken.filter((b) => b.drawn_by === p.id && !b.sample_partner_id), paidTo('staff_id', p.id)));
  const partnerRows = referrers.filter((r) => FEE_KINDS.includes(r.kind)).map((r) => row({ type: 'partner', key: 'referrer_id', id: r.id, name: r.name, person: r },
    taken.filter((b) => b.sample_partner_id === r.id), paidTo('referrer_id', r.id)))
    .filter((x) => x.samples || x.paid || x.person.active);
  const rows = [...staffRows, ...partnerRows].sort((a, b) => b.samples - a.samples || a.name.localeCompare(b.name));
  return {
    rows,
    byOwner: taken.filter((b) => !rows.some((r) => (r.type === 'staff' ? b.drawn_by === r.id : b.sample_partner_id === r.id))).length,
    totals: { samples: sum(rows, (r) => r.samples), unpriced: sum(rows, (r) => r.unpriced), earned: sum(rows, (r) => r.earned), paid: sum(rows, (r) => r.paid), due: sum(rows, (r) => r.due) },
  };
}

/** What a service fee payment was for, e.g. "12 samples drawn" / "3 samples collected". */
export const workNote = (r) => `${r.samples} sample${r.samples === 1 ? '' : 's'} ${r.type === 'partner' && r.person.kind === 'pharmacy' ? 'collected' : 'drawn'}`;

/** Costs recorded against one booking, and what's left of its bill after them. */
export function bookingCost(expenses, bookingId, billTotal) {
  const list = expenses.filter((e) => e.booking_id === bookingId);
  const cost = sum(list, (e) => e.amount);
  return { list, cost, margin: round2(Number(billTotal || 0) - cost) };
}
