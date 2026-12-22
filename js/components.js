// Reusable view pieces shared by several pages.
import { html, raw, money, fmtDate, waLink } from './ui.js';
import { icon } from './icons.js';
import { priceOf, offerIsLive } from './pricing.js';
import { store, inCart, itemById } from './store.js';

export const CATEGORY_ICON = {
  'Health Packages': 'gift', Haematology: 'drop', Diabetes: 'bolt', Thyroid: 'shield', Liver: 'flask', Kidney: 'flask',
  'Heart & Lipid': 'heart', 'Vitamins & Minerals': 'star', 'Hormones & Fertility': 'users', Pregnancy: 'heart',
  'Infections & Fever': 'microscope', 'Urine & Stool': 'flask', 'Arthritis & Bone': 'user', 'Cancer Markers': 'shield', Allergy: 'microscope',
};

export const itemUrl = (it) => `#/test/${encodeURIComponent(it.id)}`;

export function cartButton(id, { block = false, size = 'sm' } = {}) {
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
    <div class="item-meta">
      ${it.type === 'package'
        ? html`<span>${icon('flask')} ${it.includes.length} tests</span>`
        : it.parameters ? html`<span>${icon('flask')} ${it.parameters} parameter${it.parameters > 1 ? 's' : ''}</span>` : ''}
      <span>${icon('clock')} ${it.report_time}</span>
      ${/fast/i.test(it.preparation) ? html`<span>${icon('drop')} Fasting</span>` : ''}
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
    <p class="muted small" style="margin:0">${it.description}</p>
    <ul class="pkg-includes">${shown.map((t) => html`<li>${t.name.replace(/\s*\(.*\)$/, '')}</li>`)}</ul>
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

export function contactBlock(s) {
  const mapSrc = `https://www.google.com/maps?q=${encodeURIComponent(s.map_query || s.address || '')}&output=embed`;
  return html`<div class="contact-grid">
    <div class="card card-pad">
      <h3>Visit or call us</h3>
      <ul class="contact-list">
        <li>${icon('pin')}<div><b>Address</b><br><span class="muted">${s.address}</span></div></li>
        <li>${icon('clock')}<div><b>Timings</b><br><span class="muted">${s.timings}</span></div></li>
        <li>${icon('phone')}<div><b>Phone</b><br><a href="tel:+91${s.phone}">+91 ${s.phone}</a></div></li>
        ${s.email ? html`<li>${icon('file')}<div><b>Email</b><br><a href="mailto:${s.email}">${s.email}</a></div></li>` : ''}
      </ul>
      <div class="row" style="margin-top:12px">
        <a class="btn btn-primary" href="tel:+91${s.phone}">${icon('phone')} Call now</a>
        <a class="btn btn-wa" href="${waLink(s.whatsapp, `Hello ${s.lab_name}, I want to book a test.`)}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp</a>
      </div>
    </div>
    <iframe class="map-frame" title="Map" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${mapSrc}"></iframe>
  </div>`;
}
