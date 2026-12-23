// The lab's branches (Falakata, Jateswar…) and Google Maps links (no API key needed).

/** Branches from settings. Older settings with one address become a single lab. */
export function labsOf(s = {}) {
  if (Array.isArray(s.labs) && s.labs.length) return s.labs;
  return [{ id: 'main', name: s.lab_name || 'Main lab', address: s.address || '', map_query: s.map_query || s.address || '', timings: s.timings || '' }];
}
export const labById = (s, id) => labsOf(s).find((l) => l.id === id) || null;
/** "Falakata lab" style label; empty when the booking has no lab. */
export const labName = (s, id) => { const l = labById(s, id); return l ? `${l.name} lab` : ''; };

const q = (place) => encodeURIComponent(String(place || '').trim());
/** Where a stop is: exact coordinates if the customer shared them, else the typed address. */
export const placeOf = (b) => (b.lat != null && b.lng != null && b.lat !== '' ? `${Number(b.lat)},${Number(b.lng)}` : b.address || '');

export const mapsSearch = (place) => `https://www.google.com/maps/search/?api=1&query=${q(place)}`;
export const mapsEmbed = (place) => `https://www.google.com/maps?q=${q(place)}&output=embed`;
export const mapsDirections = (dest, origin = '') =>
  `https://www.google.com/maps/dir/?api=1${origin ? `&origin=${q(origin)}` : ''}&destination=${q(dest)}&travelmode=driving`;

// Google Maps directions links take at most 9 stops between start and end.
const MAX_WAYPOINTS = 9;
/**
 * Route links for stops in order, starting from the lab. Long routes are split into
 * several links that continue where the previous one ended.
 * Returns [{ from, to, url }] with 1-based stop numbers.
 */
export function routeLinks(origin, places) {
  const out = [];
  let start = origin, i = 0;
  while (i < places.length) {
    const chunk = places.slice(i, i + MAX_WAYPOINTS + 1);
    const dest = chunk[chunk.length - 1];
    const way = chunk.slice(0, -1);
    out.push({
      from: i + 1, to: i + chunk.length,
      url: `https://www.google.com/maps/dir/?api=1${start ? `&origin=${q(start)}` : ''}&destination=${q(dest)}`
        + `${way.length ? `&waypoints=${way.map(q).join('%7C')}` : ''}&travelmode=driving`,
    });
    start = dest; i += chunk.length;
  }
  return out;
}
