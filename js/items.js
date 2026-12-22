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
