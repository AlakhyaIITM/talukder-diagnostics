// Google reviews of the main (Falakata) lab, loaded live with Google's official Places API (New).
//   1. Find the listing's place ID with a Text Search for its map name and address. Asking only
//      for the ID is free and unlimited, and Google allows keeping a place ID, so it is cached.
//   2. Place Details returns the rating, the number of reviews and up to 5 reviews.
// Google's terms don't allow storing the reviews themselves, so they are fetched when shown,
// and only when the section scrolls near the screen. Each review keeps its author's name, photo
// and link, and the section credits Google Maps, as Google requires.
// https://developers.google.com/maps/documentation/places/web-service/place-details
import { html } from './ui.js';
import { icon } from './icons.js';
import { labsOf, labMapQuery } from './labs.js';
import { httpsUrl } from './reviews.js';

const API = 'https://places.googleapis.com/v1';
const FIELDS = 'id,rating,userRatingCount,reviews,googleMapsUri';

/** An Error with Google's own reason (e.g. "API key not valid") and the HTTP status, for Settings → Test. */
async function googleError(r, what) {
  let reason = '';
  try { reason = (await r.json())?.error?.message || ''; } catch { /* not JSON */ }
  return Object.assign(new Error(`${what} (${r.status})${reason ? `: ${reason}` : ''}`), { status: r.status, reason });
}

/** The lab whose Google reviews are shown: the main lab (first in Settings). */
export const reviewsLab = (s) => labsOf(s)[0];

async function placeId(s, key) {
  if (s.google_place_id) return s.google_place_id;
  const lab = reviewsLab(s);
  const query = lab && labMapQuery(lab);
  if (!query) throw new Error('No lab address to look up');
  const cacheKey = `td_place_id:${query}`;
  try { const hit = localStorage.getItem(cacheKey); if (hit) return hit; } catch { /* private mode */ }
  const r = await fetch(`${API}/places:searchText`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'places.id' },
    body: JSON.stringify({ textQuery: query, pageSize: 1 }),
  });
  if (!r.ok) throw await googleError(r, 'Places search failed');
  const id = (await r.json()).places?.[0]?.id;
  if (!id) throw new Error('The lab was not found on Google Maps');
  try { localStorage.setItem(cacheKey, id); } catch { /* ignore */ }
  return id;
}

/** { rating, count, url, reviews: [{ name, authorUrl, photo, rating, when, text, url }] } */
export async function loadGoogleReviews(s) {
  const key = String(s.google_api_key || '').trim();
  if (!key) throw new Error('No Google API key');
  const id = await placeId(s, key);
  const r = await fetch(`${API}/places/${encodeURIComponent(id)}?languageCode=en`, { headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS } });
  if (!r.ok) throw await googleError(r, 'Place details failed');
  const p = await r.json();
  return {
    rating: Number(p.rating) || 0,
    count: Number(p.userRatingCount) || 0,
    url: httpsUrl(p.googleMapsUri),
    reviews: (p.reviews || []).map((v) => ({
      name: v.authorAttribution?.displayName || 'Google user',
      authorUrl: httpsUrl(v.authorAttribution?.uri),
      photo: httpsUrl(v.authorAttribution?.photoUri),
      rating: Math.max(0, Math.min(5, Math.round(Number(v.rating) || 0))),
      when: v.relativePublishTimeDescription || '',
      text: (v.text?.text || v.originalText?.text || '').trim(),
      url: httpsUrl(v.googleMapsUri),
    })).filter((v) => v.text),
  };
}

const stars = (n) => html`<div class="stars" role="img" aria-label="${n} out of 5">${[1, 2, 3, 4, 5].map((i) => icon('star', i <= n ? 'on' : ''))}</div>`;

/** Cards for loadGoogleReviews() data, with the author credits and the Google Maps credit. */
export function googleReviewCards(g) {
  return html`<div class="grid grid-3">${g.reviews.map((v) => html`
    <figure class="card testimonial g-review" style="margin:0">
      <figcaption class="g-author">
        ${v.photo ? html`<img src="${v.photo}" alt="" width="36" height="36" loading="lazy" referrerpolicy="no-referrer">` : html`<span class="g-initial" aria-hidden="true">${v.name.slice(0, 1)}</span>`}
        <span>${v.authorUrl ? html`<a href="${v.authorUrl}" target="_blank" rel="noopener nofollow"><b>${v.name}</b></a>` : html`<b>${v.name}</b>`}<span class="sub">${v.when}</span></span>
      </figcaption>
      ${stars(v.rating)}
      <p class="g-text">${v.text}</p>
      ${v.url ? html`<a class="small" href="${v.url}" target="_blank" rel="noopener">Read on Google</a>` : ''}
    </figure>`)}</div>
    <p class="g-attr small muted">${g.count ? html`<b>${g.rating.toFixed(1)}</b> ★ from ${g.count.toLocaleString('en-IN')} reviews · ` : ''}Reviews from ${g.url ? html`<a href="${g.url}" target="_blank" rel="noopener">Google Maps</a>` : 'Google Maps'}</p>`;
}
