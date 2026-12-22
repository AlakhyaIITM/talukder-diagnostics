import { html, render, toast, emptyState } from '../ui.js';
import { icon } from '../icons.js';
import { store, itemById } from '../store.js';
import { offerCard, liveOffers, itemCard } from '../components.js';
import { setTitle } from '../nav.js';

export default function offersPage(root) {
  setTitle('Offers & coupons');
  const offers = liveOffers();
  const auto = offers.filter((o) => !o.coupon_code);
  const coupons = offers.filter((o) => o.coupon_code);
  const s = store.settings;
  const fee = Number(s.home_collection_fee) || 0;
  const selectedItems = [...new Set(auto.filter((o) => o.applies_to === 'selected').flatMap((o) => o.item_ids))].map(itemById).filter(Boolean);

  render(root, html`
    <div class="container">
      <div class="page-head"><h1>Offers & coupons</h1><p>Running offers are applied automatically. Coupons can be entered at checkout.</p></div>
      ${fee && (s.free_home_collection_above === 0 || s.free_home_collection_above === '0') ? html`
        <div class="offer-card alt" style="margin-top:16px"><div class="offer-badge">${icon('home')}</div>
          <div><h3>Free home sample collection</h3><p>Normally <span class="strike">₹${fee}</span> — now <b class="free-tag">FREE</b> on every booking.</p></div></div>` : ''}

      <section class="section-sm">
        <h2 style="font-size:1.25rem">Running offers <span class="muted small">(auto-applied)</span></h2>
        ${auto.length ? html`<div class="offer-strip">${auto.map(offerCard)}</div>` : emptyState('No running offers right now — check back soon.')}
      </section>

      <section class="section-sm">
        <h2 style="font-size:1.25rem">Coupon codes</h2>
        ${coupons.length ? html`<div class="offer-strip">${coupons.map((o, i) => html`<div>${offerCard(o, i + 1)}
          <button class="btn btn-ghost btn-sm" style="margin-top:8px" data-copy="${o.coupon_code}">Copy code ${o.coupon_code}</button></div>`)}</div>` : emptyState('No public coupons right now.')}
      </section>

      ${selectedItems.length ? html`<section class="section-sm">
        <h2 style="font-size:1.25rem">Tests on offer</h2>
        <div class="grid grid-4">${selectedItems.map(itemCard)}</div>
      </section>` : ''}
    </div>`);

  root.firstElementChild.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-copy]'); if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); toast(`Copied ${b.dataset.copy}`); }
    catch { toast(`Code: ${b.dataset.copy}`); }
  });
}
