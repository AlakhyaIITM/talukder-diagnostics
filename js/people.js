// Shared patient / family helpers (checkout and the customer dashboard).
export const RELATIONS = ['Mother', 'Father', 'Spouse', 'Son', 'Daughter', 'Sibling', 'Grandparent', 'Friend', 'Other'];
export const GENDER = { F: 'Female', M: 'Male', O: 'Other' };

/** Whole years from a YYYY-MM-DD date of birth, or '' if unknown. */
export function ageFromDob(dob, now = new Date()) {
  if (!dob) return '';
  const d = new Date(dob + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return '';
  let a = now.getFullYear() - d.getFullYear();
  if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) a--;
  return a >= 0 && a < 130 ? a : '';
}
