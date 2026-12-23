// Google Business profile: "Rate us on Google" links and schema.org data for search engines.
// Each lab has its own profile, so its links live on the lab (settings.labs[].review_url / place_url).
import { html } from './ui.js';
import { icon } from './icons.js';
import { labsOf, labById, mapsSearch, labMapQuery, parsePin } from './labs.js';

/** The link if it is a proper https:// address, else '' (never javascript: or other schemes). */
export function httpsUrl(u) {
  try { const x = new URL(String(u || '').trim()); return x.protocol === 'https:' && x.hostname.includes('.') ? x.href : ''; }
  catch { return ''; }
}

/** Labs that have a Google review link. */
export const reviewLabs = (s) => labsOf(s).filter((l) => httpsUrl(l.review_url));

/** Review link for a booking's lab, else the only lab with one; '' when unknown. */
export function reviewUrlFor(s, labId = '') {
  const own = httpsUrl(labById(s, labId)?.review_url);
  if (own) return own;
  const all = reviewLabs(s);
  return all.length === 1 ? httpsUrl(all[0].review_url) : '';
}

/** "Rate us on Google" buttons: one per lab that has a link. Nothing when no link is set. */
export function reviewButtons(s, { cls = 'btn btn-outline', labId = '' } = {}) {
  const one = labId && reviewUrlFor(s, labId);
  const labs = one ? [] : reviewLabs(s);
  if (!one && !labs.length) return '';
  const btn = (url, text) => html`<a class="${cls} review-btn" href="${url}" target="_blank" rel="noopener" data-review>${icon('star')} ${text}</a>`;
  if (one) return btn(one, 'Rate us on Google');
  return labs.length === 1 ? btn(httpsUrl(labs[0].review_url), 'Rate us on Google')
    : labs.map((l) => btn(httpsUrl(l.review_url), `Rate ${l.name} on Google`));
}

/** WhatsApp text asking a patient for a review. */
export const reviewMessage = (s, b, url) =>
  `Hello ${b.patient_name}, thank you for choosing ${s.lab_name}. If we looked after you well, could you spare a minute to rate us on Google? It helps other families find us.\n${url}`;

/**
 * schema.org MedicalBusiness entries, one per lab, for Google search.
 * https://developers.google.com/search/docs/appearance/structured-data/local-business
 */
export function businessJsonLd(s, siteUrl) {
  const logo = new URL('assets/icon-512.png', siteUrl).href;
  const labs = labsOf(s);
  return labs.map((l) => {
    const place = httpsUrl(l.place_url);
    const o = {
      '@context': 'https://schema.org',
      '@type': 'MedicalBusiness',
      '@id': `${siteUrl}#lab-${l.id}`,
      name: labs.length > 1 ? `${s.lab_name}, ${l.name}` : s.lab_name,
      url: siteUrl,
      image: logo,
      logo,
      address: { '@type': 'PostalAddress', streetAddress: l.address, addressLocality: l.name, addressCountry: 'IN' },
      hasMap: place || mapsSearch(labMapQuery(l)),
      medicalSpecialty: 'Pathology',
      currenciesAccepted: 'INR',
      paymentAccepted: 'Cash, UPI, Card',
    };
    const pin = parsePin(l.pin);
    if (pin) { const [latitude, longitude] = pin.split(',').map(Number); o.geo = { '@type': 'GeoCoordinates', latitude, longitude }; }
    const pin6 = String(l.address || '').match(/\b([1-9]\d{5})\b/); // Indian PIN code
    if (pin6) o.address.postalCode = pin6[1];
    if (/west bengal/i.test(l.address || '')) o.address.addressRegion = 'West Bengal';
    if (s.phone) o.telephone = `+91${s.phone}`;
    if (s.email) o.email = s.email;
    if (s.tagline) o.description = s.tagline;
    if (place) o.sameAs = [place];
    return o;
  });
}

/** Put the structured data in <head> (replaces the previous copy). */
export function applyJsonLd(s, siteUrl = location.origin + location.pathname) {
  let el = document.getElementById('ld-business');
  if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.id = 'ld-business'; document.head.append(el); }
  el.textContent = JSON.stringify(businessJsonLd(s, siteUrl));
}
