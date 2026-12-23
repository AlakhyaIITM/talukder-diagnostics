import { html, render, waLink } from '../ui.js';
import { icon } from '../icons.js';
import { labsOf } from '../labs.js';
import { store } from '../store.js';
import { itemCard, packageCard, offerCard, liveOffers, contactBlock, CATEGORY_ICON, sortCategories } from '../components.js';
import { go, setTitle } from '../nav.js';
import { reviewButtons } from '../reviews.js';
import { loadGoogleReviews, googleReviewCards } from '../google-reviews.js';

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
  const partner = s.partner?.show && s.partner?.name ? s.partner : null;
  const alwaysFree = s.free_home_collection_above === 0 || s.free_home_collection_above === '0';

  render(root, html`
  <section class="hero">
    <div class="hero-bg" aria-hidden="true"></div>
    <div class="container hero-inner">
      <div class="hero-copy">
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
        ${partner ? html`<a class="hero-trust" href="#partner">${icon('shield')}<span>Advanced tests processed with <b>${partner.name}</b>${(partner.accreditations || []).length ? html` · ${partner.accreditations.slice(0, 2).map((a) => a.name).join(' & ')} accredited` : ''}</span></a>` : ''}
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="hv-float hv-float-a"><div class="hv-card hv-booked">
          <span class="hv-dot">${icon('check')}</span>
          <div><b>Home collection booked</b><span>Tomorrow · ${(s.slots?.[0] || '06:30 – 07:30 AM').split('–')[0].trim()} · ${alwaysFree ? 'Free' : 'At your door'}</span></div>
        </div></div>
        <div class="hv-card hv-report">
          <div class="hv-head"><span class="perk-icon">${icon('file')}</span><div><b>Your report is ready</b><span>Sample report · verified by pathologist</span></div></div>
          ${[['Haemoglobin', '13.8 g/dL', 62], ['TSH', '2.1 µIU/mL', 40], ['Vitamin D', '32 ng/mL', 55], ['HbA1c', '5.4 %', 35]].map(([n, v, pos], i) => html`
          <div class="hv-row" style="--i:${i}"><span>${n}</span><b>${v}</b><span class="hv-bar"><i style="left:${pos}%"></i></span></div>`)}
          <div class="hv-foot">${icon('download')} Download PDF</div>
        </div>
        <div class="hv-float hv-float-b"><div class="hv-card hv-wa">${icon('whatsapp')}<span>Report sent on WhatsApp</span></div></div>
      </div>
    </div>
  </section>

  <section class="perk-strip" aria-label="Why book with us">
    <div class="container perk-grid">
      <div class="perk"><div class="perk-icon">${icon('home')}</div><div><b>Free home collection ${fee && alwaysFree ? html`<span class="strike small">₹${fee}</span>` : ''}</b><span>At your door from ${(s.slots?.[0] || '6:30 AM').split('–')[0].trim()}</span></div></div>
      <div class="perk"><div class="perk-icon">${icon('file')}</div><div><b>Reports on your phone</b><span>Most within 24 hours</span></div></div>
      <div class="perk"><div class="perk-icon">${icon('shield')}</div><div><b>Accurate & verified</b><span>${s.accreditation}</span></div></div>
      <div class="perk"><div class="perk-icon">${icon('rupee')}</div><div><b>Pay at visit</b><span>Cash, UPI or card</span></div></div>
    </div>
  </section>

  ${banners.length ? html`<section class="section-sm"><div class="container offer-strip">${banners.map(offerCard)}</div></section>` : ''}

  <section class="section">
    <div class="container">
      <div class="section-head"><div><h2>Popular health packages</h2><p>Complete checkups at a fraction of the price of individual tests</p></div><a class="btn btn-ghost btn-sm" href="#/packages">All packages ${icon('chevron')}</a></div>
      <div class="grid grid-3">${popularPkgs.map((p) => packageCard(p, { maxTests: 6 }))}</div>
    </div>
  </section>

  ${partner ? partnerSection(partner, s) : ''}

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

  ${s.google_api_key || (s.testimonials || []).length || reviewButtons(s) ? html`<section class="section defer" id="reviews" aria-labelledby="reviews-title">
    <div class="container">
      <div class="section-head"><div><h2 id="reviews-title">What our patients say</h2></div>${reviewButtons(s) ? html`<div class="review-row">${reviewButtons(s, { cls: 'btn btn-outline btn-sm' })}</div>` : ''}</div>
      <div id="rv-body" aria-live="polite">${(s.testimonials || []).length || !s.google_api_key ? testimonialCards(s.testimonials || []) : html`<p class="muted">Loading reviews from Google…</p>`}</div>
    </div>
  </section>` : ''}

  <section class="section defer" style="padding-top:0" id="contact">
    <div class="container">
      <div class="section-head"><div><h2>Visit our labs</h2><p>Walk-ins welcome at ${labsOf(s).map((l) => l.name).join(' and ')}</p></div></div>
      ${contactBlock(s)}
    </div>
  </section>`);

  // Google reviews load when the section comes near the screen; the lab's own quotes stay if they can't
  const rv = root.querySelector('#reviews');
  const fallBack = () => { // no Google reviews: the lab's own quotes, else the "Rate us" invitation, else nothing
    if (!rv?.isConnected || (s.testimonials || []).length) return;
    if (reviewButtons(s)) render(rv.querySelector('#rv-body'), testimonialCards([])); else rv.remove();
  };
  if (rv && s.google_api_key && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      try {
        const g = await loadGoogleReviews(s);
        if (g.reviews.length && rv.isConnected) render(rv.querySelector('#rv-body'), googleReviewCards(g));
        else fallBack();
      } catch (err) {
        console.warn('Google reviews:', err.message);
        fallBack();
      }
    }, { rootMargin: '600px 0px' });
    io.observe(rv);
  }

  root.querySelector('#hero-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    go(q ? `#/tests?q=${encodeURIComponent(q)}` : '#/tests');
  });
}


// The reference lab we send specialised tests to. Their own published figures, in our words, linked back.
function partnerSection(p, s) {
  const host = (() => { try { const u = new URL(p.url); return u.protocol === 'https:' ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; } })();
  return html`<section class="section defer partner" id="partner" aria-labelledby="partner-title">
    <div class="container">
      <div class="partner-panel">
        <div class="partner-copy">
          <span class="partner-eyebrow">Our reference lab partner</span>
          <h2 id="partner-title">Specialised tests, processed by ${p.name}</h2>
          <p>${p.blurb}</p>
          ${(p.highlights || []).length ? html`<ul class="partner-points">${p.highlights.map((h) => html`<li>${icon('check')}<span>${h}</span></li>`)}</ul>` : ''}
          ${host ? html`<a class="btn btn-light btn-sm" href="${p.url}" target="_blank" rel="noopener">About ${p.name} on ${host}${icon('chevron')}</a>` : ''}
        </div>
        ${(p.stats || []).length ? html`<dl class="partner-stats">${p.stats.map((x) => html`<div><dt>${x.label}</dt><dd>${x.value}</dd></div>`)}</dl>` : ''}
        ${(p.accreditations || []).length ? html`<div class="partner-accr">
          <h3>Accreditations & quality programmes</h3>
          <ul>${p.accreditations.map((a) => html`<li><b>${a.name}</b><span>${a.body}</span></li>`)}</ul>
        </div>` : ''}
        <p class="partner-note">Figures and accreditations as published by ${p.legal || p.name}${host ? ` on ${host}` : ''}. ${s.lab_name} collects your sample and gives you your report.</p>
      </div>
    </div>
  </section>`;
}

// The lab's own patient quotes (Admin → Settings → Testimonials), shown when Google reviews aren't available;
// with none, an invitation to leave a review (the section then has only the "Rate us on Google" button).
const testimonialCards = (list) => (list.length ? html`<div class="grid grid-3">${list.map((t) => html`
  <figure class="card testimonial" style="margin:0">
    <div class="stars" role="img" aria-label="${t.rating || 5} out of 5">${[1, 2, 3, 4, 5].map((n) => icon('star', n <= (t.rating || 5) ? 'on' : ''))}</div>
    <p>“${t.text}”</p>
    <figcaption><b>${t.name}</b></figcaption>
  </figure>`)}</div>` : html`<p class="muted" style="margin:0">Been to our lab? Your review on Google helps other families find us.</p>`);
