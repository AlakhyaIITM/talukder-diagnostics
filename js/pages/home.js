import { html, render, waLink } from '../ui.js';
import { icon } from '../icons.js';
import { labsOf } from '../labs.js';
import { store } from '../store.js';
import { itemCard, packageCard, offerCard, liveOffers, contactBlock, CATEGORY_ICON, sortCategories } from '../components.js';
import { go, setTitle } from '../nav.js';
import { reviewButtons } from '../reviews.js';

const QUICK = ['Full Body', 'Thyroid', 'Diabetes', 'Vitamin D', 'Fever', 'Lipid'];

export default function home(root) {
  setTitle('');
  const s = store.settings;
  const tests = store.items.filter((i) => i.type === 'test');
  const packages = store.items.filter((i) => i.type === 'package');
  const popularPkgs = [...packages].sort((a, b) => (b.popular - a.popular) || (a.sort - b.sort)).slice(0, 3);
  const popularTests = tests.filter((t) => t.popular).slice(0, 8);
  const banners = liveOffers().filter((o) => o.show_banner).slice(0, 3);
  const allCats = sortCategories(new Set(tests.map((t) => t.category)));
  const cats = allCats.slice(0, 11); // the rest are one tap away under "All categories"
  const fee = Number(s.home_collection_fee) || 0;
  const alwaysFree = s.free_home_collection_above === 0 || s.free_home_collection_above === '0';

  render(root, html`
  <section class="hero">
    <div class="container hero-inner">
      <div>
        <span class="eyebrow">${icon('home')} Home sample collection${alwaysFree && fee ? html` — <span class="strike">₹${fee}</span>&nbsp;<b class="free-tag">FREE</b>` : ''}</span>
        <h1>Blood tests at home.<br><em>Reports on your phone.</em></h1>
        <p class="hero-lead">${s.tagline}</p>
        <form class="search-box" id="hero-search" role="search">
          ${icon('search')}
          <input name="q" type="search" placeholder="Search thyroid, CBC, sugar…" aria-label="Search tests" autocomplete="off" spellcheck="false" enterkeyhint="search">
          <button class="btn btn-primary btn-sm" type="submit">Search</button>
        </form>
        <div class="quick-chips">${QUICK.map((q) => html`<a class="chip" href="#/tests?q=${encodeURIComponent(q)}">${q}</a>`)}</div>
        <div class="hero-ctas">
          <a class="btn btn-primary btn-lg" href="#/packages">View health packages</a>
          <a class="btn btn-wa btn-lg" href="${waLink(s.whatsapp, `Hello ${s.lab_name}, I want to book a home collection.`)}" target="_blank" rel="noopener">${icon('whatsapp')} Book on WhatsApp</a>
        </div>
        <div class="stats">
          <div class="stat"><b>${s.years || 10}+</b><span>years of service</span></div>
          <div class="stat"><b>${s.happy_patients || '25,000+'}</b><span>happy patients</span></div>
          <div class="stat"><b>${tests.length}+</b><span>tests available</span></div>
        </div>
      </div>
      <aside class="hero-card" aria-label="Why book with us">
        <h3>Why book with us</h3>
        <div class="perk"><div class="perk-icon">${icon('home')}</div><div><b>Free home collection ${fee && alwaysFree ? html`<span class="strike small">₹${fee}</span>` : ''}</b><span>Trained phlebotomist at your door, as early as ${(s.slots?.[0] || '6:30 AM').split('–')[0].trim()}</span></div></div>
        <div class="perk"><div class="perk-icon">${icon('file')}</div><div><b>Reports on your phone</b><span>Download from your account — most within 24 hours</span></div></div>
        <div class="perk"><div class="perk-icon">${icon('shield')}</div><div><b>Accurate & verified</b><span>${s.accreditation}</span></div></div>
        <div class="perk"><div class="perk-icon">${icon('rupee')}</div><div><b>Pay at visit</b><span>No online payment needed — cash, UPI or card</span></div></div>
      </aside>
    </div>
  </section>

  ${banners.length ? html`<section class="section-sm"><div class="container offer-strip">${banners.map(offerCard)}</div></section>` : ''}

  <section class="section">
    <div class="container">
      <div class="section-head"><div><h2>Popular health packages</h2><p>Complete checkups at a fraction of the price of individual tests</p></div><a class="btn btn-ghost btn-sm" href="#/packages">All packages ${icon('chevron')}</a></div>
      <div class="grid grid-3">${popularPkgs.map((p) => packageCard(p, { maxTests: 6 }))}</div>
    </div>
  </section>

  <section class="section defer" style="padding-top:0">
    <div class="container">
      <div class="section-head"><div><h2>Most booked tests</h2><p>Prices include all charges · Pay at the time of collection</p></div><a class="btn btn-ghost btn-sm" href="#/tests">All ${tests.length} tests ${icon('chevron')}</a></div>
      <div class="grid grid-4">${popularTests.map(itemCard)}</div>
    </div>
  </section>

  <section class="section defer" style="padding-top:0">
    <div class="container">
      <div class="section-head"><div><h2>Browse by category</h2></div></div>
      <div class="grid grid-4">${cats.map((c) => html`
        <a class="card cat-tile" href="#/tests?cat=${encodeURIComponent(c)}">
          <span class="perk-icon">${icon(CATEGORY_ICON[c] || 'flask')}</span>
          <span><b>${c}</b><span>${tests.filter((t) => t.category === c).length} tests</span></span>
        </a>`)}
        ${allCats.length > cats.length ? html`<a class="card cat-tile" href="#/tests">
          <span class="perk-icon">${icon('grid')}</span>
          <span><b>All categories</b><span>${tests.length} tests</span></span>
        </a>` : ''}</div>
    </div>
  </section>

  <section class="section defer section-white">
    <div class="container">
      <div class="section-head"><div><h2>How it works</h2><p>Book in under a minute — no payment needed online</p></div></div>
      <div class="steps">
        <div class="card step"><h3>Book online</h3><p>Pick your tests and a time slot, for yourself or family.</p></div>
        <div class="card step"><h3>We collect the sample</h3><p>At your home${fee && alwaysFree ? ' for free' : ''}, or visit our lab — no waiting.</p></div>
        <div class="card step"><h3>Get your report</h3><p>Download it from your account. We’ll also WhatsApp you.</p></div>
        <div class="card step"><h3>Pay at visit</h3><p>Cash, UPI or card. You get a proper invoice.</p></div>
      </div>
    </div>
  </section>

  <section class="section defer">
    <div class="container">
      <div class="section-head"><div><h2>What our patients say</h2></div>${reviewButtons(s) ? html`<div class="review-row">${reviewButtons(s, { cls: 'btn btn-outline btn-sm' })}</div>` : ''}</div>
      <div class="grid grid-3">${(s.testimonials || []).map((t) => html`
        <figure class="card testimonial" style="margin:0">
          <div class="stars" role="img" aria-label="${t.rating || 5} out of 5">${[1, 2, 3, 4, 5].map((n) => icon('star', n <= (t.rating || 5) ? 'on' : ''))}</div>
          <p>“${t.text}”</p>
          <figcaption><b>${t.name}</b></figcaption>
        </figure>`)}</div>
    </div>
  </section>

  <section class="section defer" style="padding-top:0" id="contact">
    <div class="container">
      <div class="section-head"><div><h2>Visit our labs</h2><p>Walk-ins welcome at ${labsOf(s).map((l) => l.name).join(' and ')}</p></div></div>
      ${contactBlock(s)}
    </div>
  </section>`);

  root.querySelector('#hero-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    go(q ? `#/tests?q=${encodeURIComponent(q)}` : '#/tests');
  });
}

