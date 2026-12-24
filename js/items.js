// Small helpers about catalogue items, shared by the shop, checkout and admin.

/**
 * True when a test needs fasting. Reads the free-text preparation note, so
 * "Fasting 10–12 hours" → true, but "No fasting needed" / "Fasting not required" /
 * "Non-fasting sample" → false.
 */
export function needsFasting(item) {
  const t = String(item?.preparation || '').toLowerCase();
  if (!/fast/.test(t)) return false;
  return !/\b(no|not|non|without)\b[\s-]*(\w+\s+){0,2}fast|fast\w*\s+(is\s+)?not\s+(needed|required|necessary)|non-?fasting/.test(t);
}

/**
 * A booking made with only a doctor's prescription has no tests yet: the lab reads the
 * prescription, calls the patient and then sets the tests (Admin → booking → Set the tests).
 */
export const rxOnly = (b) => !(b?.items || []).length;
/** The booking's test names, or a line saying they come from the prescription. */
export const testNames = (b, { staff = false } = {}) => rxOnly(b)
  ? [staff ? 'From the prescription: tests not set yet' : 'From your prescription (we’ll call to confirm)']
  : b.items.map((l) => l.name);
