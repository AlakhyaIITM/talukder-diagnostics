// Cart: review tests, apply a coupon, then continue to checkout.
import { html, render, $, money, toast, busy, flipList, swapFx } from '../ui.js';
import { needsFasting } from '../items.js';
import { icon } from '../icons.js';
import { api } from '../api/index.js';
import { store, subscribe, cartItems, removeFromCart, setCoupon, restoreCoupon, itemById } from '../store.js';
import { cartTotals, priceOf, offerIsLive, applyCoupon } from '../pricing.js';
import { itemUrl, orderSummary } from '../components.js';
import { setTitle } from '../nav.js';

export default async function cartPage(app) {
  setTitle('Your cart');
  const root = document.createElement('div'); // own element, so listeners go away with the page
  app.append(root);
  await restoreCoupon();
  let couponMsg = '';

  const paint = () => {
    const items = cartItems();
    if (!items.length) {
      render(root, html`<div class="container">
        <header class="page-head"><h1>Your cart</h1></header>
        <div class="empty card card-pad"><div class="empty-icon">${icon('cart')}</div>
          <h2>Your cart is empty</h2><p>Add tests or a health package to book a visit.</p>
          <div class="row-center"><a class="btn btn-primary" href="#/tests">Browse tests</a><a class="btn btn-outline" href="#/packages">Health packages</a></div></div>
      </div>`);
      return;
    }
    const t = cartTotals(items, store.offers, store.coupon, store.settings, 'lab');
    if (store.coupon && t.couponMessage) couponMsg = t.couponMessage;
    const overlaps = items.filter((x) => x.type === 'package').flatMap((pkg) =>
      items.filter((x) => x.type === 'test' && (pkg.includes || []).includes(x.id)).map((test) => ({ pkg, test })));
    const publicCoupons = store.offers.filter((o) => o.coupon_code && o.show_banner && offerIsLive(o));
    const next = store.profile ? '#/checkout' : `#/login?next=${encodeURIComponent('#/checkout')}`;

    render(root, html`<div class="container">
      <header class="page-head"><h1>Your cart</h1><p>${items.length} item${items.length > 1 ? 's' : ''} · No payment now — pay at your visit</p></header>
      <div class="detail-grid">
        <div class="stack">
          ${overlaps.map(({ pkg, test }) => html`<div class="notice notice-info">${icon('check')}
            <span><b>${test.name}</b> is already included in <b>${pkg.name}</b>.</span>
            <button class="btn btn-sm btn-outline" data-remove="${test.id}">Remove ${test.code || 'it'}</button></div>`)}
          <ul class="card cart-list" aria-label="Items in cart">
            ${items.map((it) => {
              const p = priceOf(it, store.offers);
              return html`<li class="cart-line">
                <div class="cart-line-main">
                  <a href="${itemUrl(it)}" class="cart-line-name">${it.name}</a>
                  ${it.description ? html`<p class="item-desc">${it.description}</p>` : ''}
                  <div class="item-meta">
                    <span>${it.type === 'package' ? ((it.includes || []).length ? `${it.includes.length} tests` : 'Health package') : it.sample_type}</span>
                    ${it.report_time ? html`<span>${icon('clock')} ${it.report_time}</span>` : ''}
                    ${needsFasting(it) ? html`<span class="warn-text">${icon('drop')} Fasting</span>` : ''}
                  </div>
                  ${p.offer ? html`<div class="offer-note">${icon('tag')} ${p.offer.title}</div>` : ''}
                </div>
                <div class="cart-line-price">
                  ${p.base > p.final ? html`<span class="strike price-was">${money(p.base)}</span>` : ''}
                  <b class="num">${money(p.final)}</b>
                </div>
                <button class="icon-btn" data-remove="${it.id}" aria-label="Remove ${it.name}">${icon('trash')}</button>
              </li>`;
            })}
          </ul>
          <a class="btn btn-ghost" href="#/tests">${icon('plus')} Add more tests</a>
        </div>

        <aside class="card card-pad sticky-side">
          <h2 class="side-title">Coupon</h2>
          ${store.coupon && !t.couponMessage
            ? html`<div class="coupon-applied"><span>${icon('tag')} <b>${store.coupon.coupon_code}</b> applied · you save ${money(t.couponDiscount)}</span>
                <button class="link-btn" data-remove-coupon>Remove</button></div>`
            : html`<form id="coupon-form" class="coupon-form" novalidate>
                <input class="input" name="code" aria-label="Coupon code" placeholder="Enter code…" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${store.coupon?.coupon_code || ''}">
                <button class="btn btn-outline" type="submit">Apply</button></form>
              ${couponMsg ? html`<p class="field-error" role="alert">${couponMsg}</p>` : ''}
              ${publicCoupons.length ? html`<div class="coupon-chips">${publicCoupons.map((o) => html`<button class="chip" data-apply="${o.coupon_code}">${o.coupon_code}<small>${o.title}</small></button>`)}</div>` : ''}`}
          <h2 class="side-title" style="margin-top:20px">Summary</h2>
          ${orderSummary(t, store.settings, { homeHint: true })}
          <a class="btn btn-primary btn-lg btn-block" href="${next}" id="to-checkout">${store.profile ? 'Continue to book' : 'Log in to book'} ${icon('chevron')}</a>
          <p class="small muted center" style="margin-top:10px">Choose home collection or lab visit and a time slot next.</p>
        </aside>
      </div>
    </div>`);
  };

  // a removed test's neighbours close the gap; a new total (coupon, removal) crossfades instead of flipping
  const draw = () => {
    const was = $('.summary .total .num', root)?.textContent;
    flipList(root, '.cart-line', (el) => el.querySelector('[data-remove]')?.dataset.remove, paint);
    const now = $('.summary .total .num', root);
    if (was && now && now.textContent !== was) swapFx(now);
  };

  const apply = async (code, btn) => {
    code = String(code || '').trim().toUpperCase();
    if (!code) { couponMsg = 'Please enter a coupon code.'; draw(); return; }
    busy(btn, true, 'Checking…');
    try {
      const c = await api.getCoupon(code);
      const t = cartTotals(cartItems(), store.offers, null, store.settings, 'lab');
      const r = c ? applyCoupon(c, t.total) : { ok: false, message: `Coupon ${code} is not valid` };
      if (r.ok) { setCoupon(c); couponMsg = ''; toast(`Coupon applied — you save ${money(r.discount)}`); }
      else { setCoupon(null); couponMsg = r.message === 'Invalid coupon' ? `Coupon ${code} is not valid` : r.message; }
    } catch (e) { couponMsg = e.message; }
    draw();
  };

  root.addEventListener('submit', (e) => {
    if (e.target.id !== 'coupon-form') return;
    e.preventDefault(); apply(e.target.elements.code.value, e.target.querySelector('button'));
  });
  root.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-remove]');
    if (rm) { const it = itemById(rm.dataset.remove); removeFromCart(rm.dataset.remove); toast(`Removed ${it?.name || 'item'}`); return; }
    if (e.target.closest('[data-remove-coupon]')) { setCoupon(null); couponMsg = ''; draw(); return; }
    const ap = e.target.closest('[data-apply]');
    if (ap) apply(ap.dataset.apply, ap);
  });

  draw();
  return subscribe(draw); // re-render when the cart changes; unsubscribed on navigation
}
