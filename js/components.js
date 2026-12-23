// Reusable view pieces shared by several pages.
import { html, raw, money, fmtDate, waLink, phonesOf, fmtPhone } from './ui.js';
import { needsFasting } from './items.js';
import { icon } from './icons.js';
import { labsOf, mapsEmbed, mapsDirections, labPlace, labMapQuery } from './labs.js';
import { httpsUrl } from './reviews.js';
import { priceOf, offerIsLive, homeIsFree } from './pricing.js';
import { store, inCart, itemById, isAdmin } from './store.js';

// Key order is the order categories are listed in (most asked-for first).
export const CATEGORY_ICON = {
  'Health Packages': 'gift', Haematology: 'drop', Diabetes: 'bolt', Thyroid: 'shield', 'Heart & Lipid': 'heart',
  Liver: 'flask', Kidney: 'flask', 'Vitamins & Minerals': 'star', 'Infections & Fever': 'microscope',
  'Hormones & Fertility': 'users', Pregnancy: 'heart', 'Urine & Stool': 'flask', 'Autoimmune & Arthritis': 'user',
  'Hepatitis & HIV': 'shield', Tuberculosis: 'microscope', 'Allergy & Immunity': 'microscope', 'Digestive Health': 'flask',
  'Cancer Markers': 'shield', 'Blood Clotting': 'drop', 'Cultures & Microbiology': 'microscope', 'Biopsy & Cytology': 'microscope',
  'Drug Levels & Toxicology': 'flask', 'Genetic Tests': 'grid',
};
const CAT_ORDER = Object.keys(CATEGORY_ICON);
/** Sorts category names into the order above; unknown ones go last, A–Z. */
export const sortCategories = (cats) => [...cats].sort((a, b) => {
  const ia = CAT_ORDER.indexOf(a), ib = CAT_ORDER.indexOf(b);
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b);
});

export const itemUrl = (it) => `#/test/${encodeURIComponent(it.id)}`;

export function cartButton(id, { block = false, size = 'sm' } = {}) {
  // lab staff don't shop: they book a patient from the admin panel, with this test already added
  if (isAdmin()) return html`<a class="btn btn-outline btn-${size} ${block ? 'btn-block' : ''}" href="#/admin/new?item=${encodeURIComponent(id)}">${icon('plus')} ${block ? 'Book for a patient' : 'Book'}</a>`;
  const added = inCart(id);
  return html`<button class="btn ${added ? 'btn-added' : 'btn-primary'} btn-${size} ${block ? 'btn-block' : ''}" data-cart-id="${id}" data-block="${block ? 1 : ''}" data-size="${size}" aria-pressed="${added}">
    ${added ? html`${icon('check')} Added` : html`${icon('plus')} Add`}</button>`;
}
/** Update cart buttons in place after the cart changes (no full re-render). */
export function refreshCartButtons(root = document) {
  root.querySelectorAll('[data-cart-id]').forEach((btn) => {
    const added = inCart(btn.dataset.cartId);
    btn.classList.toggle('btn-added', added);
    btn.classList.toggle('btn-primary', !added);
    btn.setAttribute('aria-pressed', added);
    btn.innerHTML = (added ? html`${icon('check')} Added` : html`${icon('plus')} Add`).s;
  });
}

export function priceBlock(it) {
  const p = priceOf(it, store.offers);
  return html`<div class="price">
    ${p.mrp > p.final ? html`<span><span class="strike price-was">${money(p.mrp)}</span> <span class="price-off">${p.pctOff}% off</span></span>` : ''}
    <span class="price-now">${money(p.final)}</span>
  </div>`;
}

export function itemCard(it) {
  const p = priceOf(it, store.offers);
  return html`<article class="card item-card">
    <div class="row-between" style="align-items:start">
      <span class="tag">${it.type === 'package' ? 'Package' : it.category}</span>
      ${it.popular ? html`<span class="tag tag-accent">Popular</span>` : ''}
    </div>
    <h3><a href="${itemUrl(it)}">${it.name}</a></h3>
    ${it.description ? html`<p class="item-desc">${it.description}</p>` : ''}
    <div class="item-meta">
      ${it.type === 'package'
        ? (it.includes.length ? html`<span>${icon('flask')} ${it.includes.length} tests</span>` : '')
        : it.parameters ? html`<span>${icon('flask')} ${it.parameters} parameter${it.parameters > 1 ? 's' : ''}</span>` : ''}
      ${it.report_time ? html`<span>${icon('clock')} ${it.report_time}</span>` : ''}
      ${needsFasting(it) ? html`<span>${icon('drop')} Fasting</span>` : ''}
    </div>
    ${p.offer ? html`<div class="offer-note">${icon('tag')} ${p.offer.title.split('—')[0].trim()}</div>` : ''}
    <div class="item-foot">${priceBlock(it)}${cartButton(it.id)}</div>
  </article>`;
}

export function packageCard(it, { maxTests = 8 } = {}) {
  const tests = it.includes.map(itemById).filter(Boolean);
  const shown = tests.slice(0, maxTests);
  const p = priceOf(it, store.offers);
  return html`<article class="card item-card pkg-card ${it.popular ? 'popular' : ''}">
    <div class="row-between" style="align-items:start">
      <span class="tag">${it.tag || 'Package'}</span>
      ${it.popular ? html`<span class="tag tag-accent">Bestseller</span>` : ''}
    </div>
    <h3><a href="${itemUrl(it)}">${it.name}</a></h3>
    <p class="item-desc">${it.description}</p>
    ${shown.length ? html`<ul class="pkg-includes">${shown.map((t) => html`<li>${t.name.replace(/\s*\(.*\)$/, '')}</li>`)}</ul>` : ''}
    ${tests.length > shown.length ? html`<a class="small" href="${itemUrl(it)}">+ ${tests.length - shown.length} more tests</a>` : ''}
    ${p.offer ? html`<div class="offer-note">${icon('tag')} Extra ${p.offer.discount_type === 'percent' ? `${p.offer.value}%` : money(p.offer.value)} off applied</div>` : ''}
    <div class="item-foot">${priceBlock(it)}${cartButton(it.id)}</div>
  </article>`;
}

export function offerCard(o, i = 0) {
  const badge = o.discount_type === 'percent' ? `${Number(o.value)}%<br>OFF` : `₹${Number(o.value)}<br>OFF`;
  return html`<div class="offer-card ${i % 2 ? 'alt' : ''}">
    <div class="offer-badge">${raw(badge)}</div>
    <div>
      <h3>${o.title}</h3>
      <p>${o.description}</p>
      <p class="small" style="margin-top:6px">
        ${o.coupon_code ? html`Use code <span class="code">${o.coupon_code}</span> · ` : html`<b>Auto-applied</b> · `}
        ${o.end_date ? `Valid till ${fmtDate(o.end_date)}` : 'Limited period'}
      </p>
    </div>
  </div>`;
}

export const liveOffers = () => store.offers.filter((o) => offerIsLive(o));

/** One card per lab (address, timings, map, directions) plus the shared phone / WhatsApp. */
export function contactBlock(s) {
  const labs = labsOf(s);
  return html`<div class="lab-cards">
    ${labs.map((l) => html`<div class="card lab-card" data-lab="${l.id}">
      <iframe class="map-frame" title="Map of our ${l.name} lab" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${mapsEmbed(labMapQuery(l))}"></iframe>
      <div class="card-pad">
        <h3>${l.name}${labs.length > 1 ? ' lab' : ''}</h3>
        <ul class="contact-list">
          <li>${icon('pin')}<div><b>Address</b><br><span class="muted">${l.address}</span></div></li>
          ${l.timings ? html`<li>${icon('clock')}<div><b>Timings</b><br><span class="muted">${l.timings}</span></div></li>` : ''}
        </ul>
        <div class="lab-card-actions">
          <a class="btn btn-ghost btn-sm" href="${mapsDirections(labPlace(l))}" target="_blank" rel="noopener">${icon('pin')} Directions</a>
          ${httpsUrl(l.place_url) ? html`<a class="btn btn-ghost btn-sm" href="${httpsUrl(l.place_url)}" target="_blank" rel="noopener">Photos & reviews</a>` : ''}
          ${httpsUrl(l.review_url) ? html`<a class="btn btn-outline btn-sm review-btn" href="${httpsUrl(l.review_url)}" target="_blank" rel="noopener" data-review>${icon('star')} Rate us on Google</a>` : ''}
        </div>
      </div>
    </div>`)}
  </div>
  <div class="card card-pad contact-bar">
    <ul class="contact-list">
      <li>${icon('phone')}<div><b>Phone</b><br>${phonesOf(s).map((p, i) => html`${i ? html`<br>` : ''}<a href="tel:+91${p}">${fmtPhone(p)}</a>`)}</div></li>
      ${s.email ? html`<li>${icon('file')}<div><b>Email</b><br><a href="mailto:${s.email}">${s.email}</a></div></li>` : ''}
    </ul>
    <div class="row">
      <a class="btn btn-primary" href="tel:+91${phonesOf(s)[0] || s.phone}">${icon('phone')} Call now</a>
      <a class="btn btn-wa" href="${waLink(s.whatsapp, `Hello ${s.lab_name}, I want to book a test.`)}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp</a>
    </div>
  </div>`;
}

/** Price summary used by the cart and checkout. t = cartTotals(...) */
export function orderSummary(t, settings, { collection = 'lab', homeHint = false } = {}) {
  const fee = Number(settings.home_collection_fee) || 0;
  let homeLine = '';
  if (collection === 'home') {
    homeLine = t.homeCharge
      ? html`<div class="summary-line"><span>Home collection</span><span>${money(t.homeCharge)}</span></div>`
      : html`<div class="summary-line"><span>Home collection</span><span>${t.homeFee ? html`<span class="strike muted">${money(t.homeFee)}</span> ` : ''}<span class="free-tag">FREE</span></span></div>`;
  } else if (homeHint && fee) {
    const free = homeIsFree(settings, t.total);
    homeLine = html`<div class="summary-line"><span>Home collection</span><span>${free ? html`<span class="strike muted">${money(fee)}</span> <span class="free-tag">FREE</span>` : html`<span class="muted small">${money(fee)} if chosen</span>`}</span></div>`;
  }
  return html`<div class="summary">
    <div class="summary-line"><span>Tests (${t.lines.length})</span><span class="num">${money(t.subtotal)}</span></div>
    ${t.offerDiscount ? html`<div class="summary-line discount"><span>Offer discount</span><span class="num">−${money(t.offerDiscount)}</span></div>` : ''}
    ${t.couponDiscount ? html`<div class="summary-line discount"><span>Coupon</span><span class="num">−${money(t.couponDiscount)}</span></div>` : ''}
    ${homeLine}
    <div class="summary-line total"><span>To pay at visit</span><span class="num">${money(t.total)}</span></div>
    ${t.subtotal > t.total ? html`<p class="save-note">You save ${money(t.subtotal - t.total + (collection === 'home' && !t.homeCharge ? t.homeFee : 0))}</p>` : ''}
  </div>`;
}
