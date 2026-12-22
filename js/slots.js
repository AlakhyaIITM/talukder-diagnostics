// Time-slot helpers for checkout. Slot labels come from settings, e.g.
// "06:30 – 07:30 AM", "11:30 AM – 12:30 PM", "04:00 – 05:00 PM".
import { todayISO } from './ui.js';

/** Minutes after midnight when a slot starts, or null if the label can't be read. */
export function slotStartMinutes(label) {
  const times = [...String(label || '').matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/gi)];
  if (!times.length) return null;
  const [, h, m = '0', ownMer] = times[0];
  const endMer = times[1]?.[3];
  let hour = Number(h);
  let mer = (ownMer || endMer || '').toUpperCase();
  // "11:00 – 12:00 PM": the slot starts in the morning even though the label ends in PM
  if (!ownMer && endMer && Number(times[1][1]) === 12 && hour < 12 && hour >= 9) mer = 'AM';
  if (mer === 'PM' && hour < 12) hour += 12;
  if (mer === 'AM' && hour === 12) hour = 0;
  return hour * 60 + Number(m);
}

/** True when a slot on `date` can no longer be booked (it starts within `leadMinutes`). */
export function slotIsPast(date, label, now = new Date(), leadMinutes = 30) {
  const today = todayISO();
  if (date > today) return false;
  if (date < today) return true;
  const start = slotStartMinutes(label);
  if (start === null) return false;
  return start < now.getHours() * 60 + now.getMinutes() + leadMinutes;
}
