import { html, render, money, waLink } from '../ui.js';
import { needsFasting } from '../items.js';
import { icon } from '../icons.js';
import { store, itemById, isAdmin } from '../store.js';
import { itemCard, cartButton, priceBlock, itemUrl } from '../components.js';
import { priceOf } from '../pricing.js';
import { setTitle } from '../nav.js';

export default function itemPage(root, { params }) {
  const it = itemById(params.id);
  if (!it) {
    setTitle('Test not found');
    render(root, html`<div class="container empty"><h2>Test not found</h2><p>It may have been removed or renamed.</p><a class="btn btn-primary" href="#/tests">Browse all tests</a></div>`);
    return;
  }
  setTitle(it.name);
  const s = store.settings;
  const p = priceOf(it, store.offers);
  const isPkg = it.type === 'package';
  const tests = isPkg ? it.includes.map(itemById).filter(Boolean) : [];
  const separate = tests.reduce((sum, t) => sum + priceOf(t, store.offers).final, 0);
  const related = store.items.filter((x) => x.id !== it.id && x.type === it.type && (isPkg || x.category === it.category)).slice(0, 4);
  const inPackages = !isPkg ? store.items.filter((x) => x.type === 'package' && x.includes.includes(it.id)).slice(0, 3) : [];
  const fee = Number(s.home_collection_fee) || 0;

  render(root, html`
  <div class="container">
    <nav class="breadcrumb"><a href="#/">Home</a> › <a href="#/tests${isPkg ? '?type=package' : `?cat=${encodeURIComponent(it.category)}`}">${isPkg ? 'Health packages' : it.category}</a> › ${it.name}</nav>
    <div class="detail-grid">
      <div class="card card-pad">
        <div class="row">
          <span class="tag">${isPkg ? (it.tag || 'Package') : it.category}</span>
          ${it.popular ? html`<span class="tag tag-accent">Popular</span>` : ''}
          ${it.code ? html`<span class="muted small">Code: ${it.code}</span>` : ''}
        </div>
        <h1 style="margin-top:12px;font-size:clamp(1.5rem,3.5vw,2rem)">${it.name}</h1>
        <p class="muted" style="font-size:1.02rem">${it.description}</p>
        <div class="mobile-buy row-between">${priceBlock(it)}${cartButton(it.id, { size: 'lg' })}</div>
        <div class="facts">
          <div class="fact"><span>Sample</span><b>${it.sample_type || 'Blood'}</b></div>
          ${it.report_time ? html`<div class="fact"><span>Report in</span><b>${it.report_time}</b></div>` : ''}
          ${it.preparation ? html`<div class="fact"><span>Preparation</span><b>${it.preparation}</b></div>` : ''}
          ${isPkg ? (tests.length ? html`<div class="fact"><span>Tests included</span><b>${tests.length}</b></div>` : '')
            : it.parameters ? html`<div class="fact"><span>Parameters</span><b>${it.parameters}</b></div>` : ''}
        </div>
        ${needsFasting(it) ? html`<div class="notice notice-warn">${icon('drop')} <b>Fasting needed:</b> ${it.preparation}. Book an early-morning slot so you don’t stay hungry for long.</div>` : ''}

        ${isPkg && !tests.length ? html`
          <div class="notice" style="margin-top:14px">${icon('flask')} <span>Want the full list of tests in this package? <a href="${waLink(s.whatsapp, `Hello, which tests are included in "${it.name}"?`)}" target="_blank" rel="noopener">Ask us on WhatsApp</a> and we'll send it.</span></div>` : ''}
        ${isPkg && tests.length ? html`
          <h2 class="subhead">What’s included (${tests.length} tests)</h2>
          <ul class="included-list">${tests.map((t) => html`<li><a href="${itemUrl(t)}"><span>${t.name}</span><span class="muted small nowrap">${t.parameters ? `${t.parameters} param.` : ''}</span></a></li>`)}</ul>
          ${separate > p.final ? html`<div class="notice notice-ok" style="margin-top:14px">${icon('gift')} Booked separately these tests cost <b>${money(separate)}</b>. With this package you save <b>${money(separate - p.final)}</b>.</div>` : ''}` : ''}

        ${inPackages.length ? html`
          <h2 style="margin-top:22px;font-size:1.2rem">Also included in these packages</h2>
          <ul class="included-list">${inPackages.map((x) => html`<li><a href="${itemUrl(x)}"><span>${x.name}</span><span class="nowrap"><b>${money(priceOf(x, store.offers).final)}</b></span></a></li>`)}</ul>` : ''}
      </div>

      <aside class="card card-pad sticky-side buy-box">
        ${priceBlock(it)}
        ${p.offer ? html`<p class="offer-note" style="margin:8px 0 0">${icon('tag')} ${p.offer.title}</p>` : ''}
        <div class="stack" style="margin-top:16px">
          ${cartButton(it.id, { block: true, size: 'lg' })}
          ${isAdmin() ? '' : html`<a class="btn btn-outline btn-block" href="#/cart">Go to cart</a>`}
        </div>
        <hr class="divider">
        <div class="perk"><div class="perk-icon">${icon('home')}</div><div><b>Home collection ${fee ? html`<span class="strike small">₹${fee}</span> ` : ''}<span class="free-tag">FREE</span></b><span>Or visit our lab — walk-ins welcome</span></div></div>
        <div class="perk"><div class="perk-icon">${icon('rupee')}</div><div><b>Pay at visit</b><span>Cash, UPI or card</span></div></div>
        <hr class="divider">
        <a class="btn btn-wa btn-block" href="${waLink(s.whatsapp, `Hello, I have a question about "${it.name}".`)}" target="_blank" rel="noopener">${icon('whatsapp')} Ask a question</a>
      </aside>
    </div>

    ${related.length ? html`<section class="section">
      <div class="section-head"><h2>${isPkg ? 'Other packages' : `More ${it.category} tests`}</h2></div>
      <div class="grid grid-4">${related.map(itemCard)}</div>
    </section>` : ''}
  </div>`);
}
