// The lab's branches (Falakata, Jateswar…) and Google Maps links.
// Maps need no API key. With CONFIG.GOOGLE_MAPS_EMBED_KEY set, the embedded maps use Google's
// official Maps Embed API instead (also free, but the key needs a Google Cloud project).
import { CONFIG } from './config.js';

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

/**
 * A lab's exact map pin as "lat,lng", from what the admin typed: "26.52107, 89.20096",
 * or a Google Maps link that contains the place's coordinates. '' if none or not valid.
 */
export function parsePin(v) {
  const t = String(v || '').trim();
  const m = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) // the place itself, in a Maps link
    || t.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/)       // plain "lat, lng"
    || t.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);              // where a Maps link was looking
  if (!m) return '';
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${lat},${lng}` : '';
}
/** Where to send people (directions, collectors' routes): the exact pin, else the map search text. */
export const labPlace = (l) => parsePin(l?.pin) || l?.map_query || l?.address || '';
/** What the embedded map shows: the business name and address bring up Google's place card. */
export const labMapQuery = (l) => l?.map_query || parsePin(l?.pin) || l?.address || '';
/** "Open in Maps": the lab's own Google Maps page if set, else a search. */
export const labMapLink = (l) => l?.place_url || mapsSearch(labMapQuery(l));

export const mapsSearch = (place) => `https://www.google.com/maps/search/?api=1&query=${q(place)}`;
export const mapsEmbed = (place) => (CONFIG.GOOGLE_MAPS_EMBED_KEY
  ? `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(CONFIG.GOOGLE_MAPS_EMBED_KEY)}&q=${q(place)}&zoom=17`
  : `https://maps.google.com/maps?q=${q(place)}&z=17&output=embed`);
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
