import { html, render, waLink, money, modal, busy } from '../ui.js';
import { icon } from '../icons.js';
import { labsOf, labMapQuery, labPlace, mapsEmbed, mapsDirections } from '../labs.js';
import { store, itemById, addToCart, isAdmin } from '../store.js';
import { packageCard, offerCard, liveOffers, openChip, CATEGORY_ICON, sortCategories, itemUrl, priceBlock, cartButton } from '../components.js';
import { priceOf } from '../pricing.js';
import { searchItems } from '../search.js';
import { needsFasting } from '../items.js';
import { go, setTitle } from '../nav.js';
import { reviewButtons, httpsUrl } from '../reviews.js';
import { loadGoogleReviews, googleReviewCards } from '../google-reviews.js';
import { labPhotos } from '../photos.js';

const QUICK = ['Full Body', 'Thyroid', 'Diabetes', 'Vitamin D', 'Fever', 'Lipid'];
// "What do you want to check?": [key, label, icon, categories (null = health packages)]
const CONCERNS = [
  ['popular', 'Popular', 'star', 'popular'],
  ['full', 'Full body', 'gift', null],
  ['diabetes', 'Diabetes', 'bolt', ['Diabetes']],
  ['thyroid', 'Thyroid', 'thyroid', ['Thyroid']],
  ['heart', 'Heart', 'heart', ['Heart & Lipid']],
  ['vitamins', 'Vitamins', 'sun', ['Vitamins & Minerals']],
  ['fever', 'Fever', 'virus', ['Infections & Fever']],
  ['organs', 'Liver, kidney', 'kidney', ['Liver', 'Kidney']],
  ['women', 'Women', 'baby', ['Hormones & Fertility', 'Pregnancy']],
];
const EASE = 'cubic-bezier(.23, 1, .32, 1)';
const REDUCED = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const FINE = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

// a heartbeat trace across the hero: flat, a beat, flat, a beat
const PULSE = 'M0 60 H260 l14 -6 l10 6 h18 l10 -42 l14 84 l12 -54 l8 12 h30 l12 -8 l12 8 H700 l14 -6 l10 6 h18 l10 -42 l14 84 l12 -54 l8 12 h30 l12 -8 l12 8 H1200';


export default function home(root) {
  setTitle('');
  const s = store.settings;
  const tests = store.items.filter((i) => i.type === 'test');
  const packages = store.items.filter((i) => i.type === 'package');
  const byPopular = (a, b) => (b.popular - a.popular) || (a.sort - b.sort);
  const popularPkgs = [...packages].sort(byPopular).slice(0, 3);
  const banners = liveOffers().filter((o) => o.show_banner).slice(0, 3);
  const allCats = sortCategories(new Set(tests.map((t) => t.category)));
  const cats = allCats.slice(0, 11); // the rest are one tap away under "All categories"
  const fee = Number(s.home_collection_fee) || 0;
  const partner = s.partner?.show && s.partner?.name ? s.partner : null;
  const alwaysFree = s.free_home_collection_above === 0 || s.free_home_collection_above === '0';
  const firstSlot = (s.slots?.[0] || '06:30 – 07:30 AM').split('–')[0].trim();
  const wa = waLink(s.whatsapp, `Hello ${s.lab_name}, I want to book a home collection.`);
  const labs = labsOf(s);
  // the hero's entrance plays once per visit; coming back to the home page shows it straight away
  let seen = false;
  try { seen = sessionStorage.getItem('td_intro') === '1'; sessionStorage.setItem('td_intro', '1'); } catch { /* private mode */ }
  const concerns = CONCERNS.map(([key, label, ic, cats]) => {
    const list = store.items.filter((i) => (cats === 'popular' ? i.type === 'test' && i.popular : cats ? i.type === 'test' && cats.includes(i.category) : i.type === 'package')).sort(byPopular);
    return { key, label, ic, list, href: cats === 'popular' ? '#/tests' : cats ? `#/tests?cat=${encodeURIComponent(cats[0])}` : '#/packages' };
  }).filter((c) => c.list.length);
  let picked = 0; // the concern picked last time on this visit comes back selected
  try { picked = Math.max(0, concerns.findIndex((c) => c.key === sessionStorage.getItem('td_concern'))); } catch { /* private mode */ }
  const photos = labPhotos(s);
  const samples = photos.some((p) => p.sample);
  const mapLabs = labs.filter((l) => httpsUrl(l.place_url));
  const picks = popularPkgs.length ? popularPkgs : tests.filter((t) => t.popular).slice(0, 3);

  render(root, html`
  <section class="hero ${seen ? 'intro-seen' : ''}">
    <div class="hero-bg" aria-hidden="true">
    </div>
    <div class="container hero-inner">
      <div class="hero-copy">
        <span class="eyebrow"><span class="live-dot"></span> Home sample collection${alwaysFree && fee ? html` — <span class="strike">₹${fee}</span>&nbsp;<b class="free-tag">FREE</b>` : ''}</span>
        <h1>Blood tests at home.<br><em>Reports on your phone.</em></h1>
        <p class="hero-lead">${s.tagline}</p>
        <form class="search-box" id="hero-search" role="search">
          ${icon('search')}
          <input name="q" type="search" placeholder="Search thyroid, CBC, sugar…" aria-label="Search tests" autocomplete="off" spellcheck="false" enterkeyhint="search"
            role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="hs-list">
          <button class="btn btn-primary btn-sm" type="submit">Search</button>
          <div class="suggest" id="hs-list" role="listbox" aria-label="Matching tests" hidden></div>
        </form>
        <div class="quick-chips" aria-label="Quick links"><a class="chip chip-rx" href="#/checkout?rx=1">${icon('file')} Have a prescription?</a>${QUICK.map((q) => html`<a class="chip" href="#/tests?q=${encodeURIComponent(q)}">${q}</a>`)}</div>
        <!-- the heartbeat runs under the search, on the left, where nothing covers it -->
        <svg class="hero-pulse" aria-hidden="true" focusable="false" viewBox="0 0 1200 120" preserveAspectRatio="none"><path class="pulse-base" d="${PULSE}"/><path class="pulse-run" d="${PULSE}" pathLength="1000"/></svg>
      </div>

      ${picks.length ? html`<div class="hero-book">
        <span class="hb-ring" aria-hidden="true"></span>
        <form class="qb" id="quick-book" aria-labelledby="qb-title">
          <div class="qb-head">
            <h2 id="qb-title">Book a home visit</h2>
            <span class="qb-sub">${icon('clock')} From ${firstSlot}, every day</span>
          </div>
          <fieldset class="qb-picks">
            <legend>Choose a checkup</legend>
            ${picks.map((it, i) => { const p = priceOf(it, store.offers); return html`<label class="qb-pick">
              <input type="radio" name="qb" value="${it.id}" ${i === 0 ? 'checked' : ''} data-price="${p.final}">
              <span class="qb-tick" aria-hidden="true">${icon('check')}</span>
              <span class="qb-pick-body"><b>${it.name}</b><small>${[it.type === 'package' ? (it.includes.length ? `${it.includes.length} tests` : 'Health package') : it.category, needsFasting(it) ? 'Fasting' : ''].filter(Boolean).join(' · ')}</small></span>
              <span class="qb-pick-price">${p.mrp > p.final ? html`<s>${money(p.mrp)}</s>` : ''}<b>${money(p.final)}</b></span>
            </label>`; })}
          </fieldset>
          <a class="qb-own" href="#/tests">Or choose your own tests ${icon('chevron')}</a>
          <div class="qb-foot">
            <div class="qb-total"><span>Pay at visit${alwaysFree ? ' · collection free' : ''}</span><b id="qb-total">${money(priceOf(picks[0], store.offers).final)}</b></div>
            <button class="btn btn-primary btn-lg" type="submit">Continue ${icon('chevron')}</button>
          </div>
          <a class="qb-wa" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} Or book on WhatsApp</a>
        </form>
        <div class="hb-chip hb-chip-a" aria-hidden="true"><span class="hb-dot">${icon('file')}</span><span><b>Report ready</b><small>Sent on WhatsApp</small></span></div>
        <div class="hb-chip hb-chip-b" aria-hidden="true">${icon('rupee')}<span>Pay at visit · Cash, UPI, card</span></div>
      </div>` : ''}
    </div>
  </section>

  <section class="proof" data-reveal="proof" aria-label="Why people choose us">
    <div class="container proof-row">
      <div class="proof-item"><b class="count">${s.years || 10}+</b><span>years of service</span></div>
      <div class="proof-item"><b class="count">${s.happy_patients || '25,000+'}</b><span>happy patients</span></div>
      <div class="proof-item"><b>24<small>h</small></b><span>most reports</span></div>
      ${partner ? html`<a class="proof-item hero-trust" href="${httpsUrl(partner.url) || '#partner'}" ${httpsUrl(partner.url) ? html`target="_blank" rel="noopener"` : ''}><span class="proof-ic">${icon('shield')}</span><span>Advanced tests by <b>${partner.name}</b>${(partner.accreditations || []).length ? html`<small>${partner.accreditations.slice(0, 2).map((a) => a.name).join(' & ')} accredited</small>` : ''}</span></a>`
        : html`<div class="proof-item"><span class="proof-ic">${icon('rupee')}</span><span>Pay at visit<small>Cash, UPI or card</small></span></div>`}
    </div>
  </section>

  ${concerns.length ? html`<section class="section finder" data-reveal="finder" aria-labelledby="finder-title">
    <div class="container">
      <div class="section-head"><div><h2 id="finder-title">What would you like to check?</h2><p>Pick a concern to see the tests most people book for it</p></div></div>
      <div class="finder-tabs" role="tablist" aria-label="Health concerns">${concerns.map((c, i) => html`
        <button class="finder-tab" role="tab" id="ft-${c.key}" aria-controls="fp" aria-selected="${i === picked}" tabindex="${i === picked ? 0 : -1}" data-key="${c.key}"><span class="ft-ic">${icon(c.ic)}</span><span>${c.label}</span></button>`)}
      </div>
      <div class="finder-panel" id="fp" role="tabpanel" aria-labelledby="ft-${concerns[picked].key}" tabindex="0">${finderPanel(concerns[picked])}</div>
    </div>
  </section>` : ''}

  ${banners.length ? html`<section class="section-sm" data-reveal="offers"><div class="container"><div class="offer-strip">${banners.map(offerCard)}</div></div></section>` : ''}

  <section class="section" data-reveal="packages">
    <div class="container">
      <div class="section-head"><div><h2>Popular health packages</h2><p>Complete checkups for less than the tests cost one by one</p></div><div class="head-actions">${railNav('packages')}<a class="btn btn-ghost btn-sm" href="#/packages">All packages ${icon('chevron')}</a></div></div>
      <div class="grid grid-3 rail">${popularPkgs.map((p) => packageCard(p, { maxTests: 5 }))}</div>
    </div>
  </section>

  <section class="section defer how" data-reveal="how" aria-labelledby="how-title">
    <div class="container">
      <div class="section-head"><div><h2 id="how-title">How it works</h2><p>No payment online, no queue at the lab</p></div></div>
      <ol class="how-steps">
        <li><span class="how-ic">${icon('calendar')}</span><h3>Book in a minute</h3><p>Pick tests and a time here, or send us a WhatsApp. Book for family too.</p></li>
        <li><span class="how-ic">${icon('home')}</span><h3>We come to you</h3><p>Our collector takes the sample at your home${fee && alwaysFree ? ', free' : ''}. Pay then:</p><div class="pay-pills"><span>Cash</span><span>UPI</span><span>Card</span></div></li>
        <li><span class="how-ic">${icon('file')}</span><h3>Report on your phone</h3><p>Most within 24 hours, in your account and on WhatsApp.</p></li>
      </ol>
    </div>
  </section>

  <section class="section defer gallery" data-reveal="gallery" aria-labelledby="gal-title">
    <div class="container">
      <div class="section-head"><div><h2 id="gal-title">Inside our labs</h2><p>${samples ? 'Sample pictures for now: our own photos are coming soon' : `Our labs in ${labs.map((l) => l.name).join(' and ')}`}</p></div><div class="head-actions">${railNav('photos')}</div></div>
      <ul class="grid gal-grid rail" role="list">${photos.map((p, i) => html`<li><figure>
        <button type="button" class="gal-open" data-photo="${i}" aria-label="View larger: ${p.caption || `photo ${i + 1}`}"><img src="${p.url}" alt="${p.sample ? `Illustration: ${p.caption}` : p.caption || ''}" width="576" height="432" loading="lazy" decoding="async"></button>
        <figcaption>${p.caption || ''}${p.sample ? html`<span class="gal-tag">Illustration</span>` : ''}</figcaption></figure></li>`)}</ul>
      ${mapLabs.length ? html`<p class="gal-maps">${icon('pin')} ${samples ? 'See real photos' : 'More photos'} on Google Maps: ${mapLabs.map((l, i) => html`${i ? ' · ' : ''}<a href="${httpsUrl(l.place_url)}" target="_blank" rel="noopener">${l.name}</a>`)}</p>` : ''}
    </div>
  </section>

  ${partner ? partnerSection(partner, s) : ''}

  ${s.google_api_key || (s.testimonials || []).length || reviewButtons(s) ? html`<section class="section defer" id="reviews" aria-labelledby="reviews-title">
    <div class="container">
      <div class="section-head"><div><h2 id="reviews-title">What our patients say</h2></div>${reviewButtons(s) ? html`<div class="review-row">${reviewButtons(s, { cls: 'btn btn-outline btn-sm' })}</div>` : ''}</div>
      <div id="rv-body" aria-live="polite">${(s.testimonials || []).length || !s.google_api_key ? testimonialCards(s.testimonials || []) : html`<p class="muted">Loading reviews from Google…</p>`}</div>
    </div>
  </section>` : ''}

  <section class="section defer" data-reveal="cats" aria-labelledby="cats-title">
    <div class="container">
      <div class="section-head"><div><h2 id="cats-title">Browse by category</h2><p>All ${tests.length} tests, grouped by what they check</p></div></div>
      <div class="cat-grid">${cats.map((c) => html`
        <a class="cat-tile" href="#/tests?cat=${encodeURIComponent(c)}">
          <span class="cat-ic">${icon(CATEGORY_ICON[c] || 'flask')}</span>
          <span class="cat-name">${c}</span><span class="cat-n">${tests.filter((t) => t.category === c).length}</span>
        </a>`)}
        ${allCats.length > cats.length ? html`<a class="cat-tile cat-all" href="#/tests">
          <span class="cat-ic">${icon('grid')}</span><span class="cat-name">All categories</span><span class="cat-n">${tests.length}</span>
        </a>` : ''}</div>
    </div>
  </section>

  <section class="section defer faq" data-reveal="faq" aria-labelledby="faq-title">
    <div class="container faq-inner">
      <div class="faq-side">
        <h2 id="faq-title">Questions people ask</h2>
        <p>Still unsure? <a href="${wa}" target="_blank" rel="noopener">Ask us on WhatsApp</a> and we’ll reply.</p>
      </div>
      <div class="faq-list">${faqs(s, { fee, alwaysFree, firstSlot, partner }).map(([q, a]) => html`
        <details class="faq-item"><summary><span>${q}</span>${icon('plus')}</summary><div class="faq-a"><p>${a}</p></div></details>`)}
      </div>
      ${labsCard(labs)/* the footer right below has the call and WhatsApp buttons */}
    </div>
  </section>`);

  drift(root.querySelector('.hero'));
  const offReveal = reveals(root, { seen });
  const closeSuggest = suggest(root.querySelector('#hero-search'));
  quickBook(root.querySelector('#quick-book'));
  root.querySelectorAll('.rail').forEach(rail);
  finder(root.querySelector('.finder'), concerns);
  labTabs(root.querySelector('#contact'));
  root.querySelector('.gal-grid')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-photo]'); if (!b) return;
    const p = photos[Number(b.dataset.photo)];
    modal(html`<figure class="gal-big"><img src="${p.url}" alt="${p.sample ? `Illustration: ${p.caption}` : p.caption || ''}">
      <figcaption>${p.caption || ''}${p.sample ? html` <span class="gal-tag">Illustration, not a photo of our lab</span>` : ''}</figcaption></figure>`, { wide: true });
  });
  const offHero = heroHeader(root.querySelector('.hero'));

  // Google reviews load when the section comes near the screen; the lab's own quotes stay if they can't
  const rv = root.querySelector('#reviews');
  const fallBack = () => { // no Google reviews: the lab's own quotes, else the "Rate us" invitation, else nothing
    if (!rv?.isConnected || (s.testimonials || []).length) return;
    if (reviewButtons(s)) render(rv.querySelector('#rv-body'), testimonialCards([])); else rv.remove();
  };
  if (rv && s.google_api_key && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(async (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      try {
        const g = await loadGoogleReviews(s);
        if (g.reviews.length && rv.isConnected) render(rv.querySelector('#rv-body'), googleReviewCards(g));
        // Google sometimes sends the rating but no review texts: keep the lab's own quotes, with the real Google rating under them
        else if (g.count && rv.isConnected) render(rv.querySelector('#rv-body'), html`${testimonialCards(s.testimonials || [])}${googleRatingLine(g)}`);
        else fallBack();
      } catch (err) {
        console.warn('Google reviews:', err.message);
        fallBack();
      }
    }, { rootMargin: '600px 0px' });
    io.observe(rv);
    const below = root.querySelector('#contact'); if (below) io.observe(below); // jumping straight to the labs passes the reviews by
  }

  root.querySelector('#hero-search').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    busy(e.target.querySelector('[type=submit]'), true, 'Searching…'); // on slow 4G the results page can take a moment
    go(q ? `#/tests?q=${encodeURIComponent(q)}` : '#/tests');
  });
  return () => { offHero(); closeSuggest(); offReveal(); }; // the router calls this when the page is left
}

// The hero's booking card: pick a checkup (native radios, so arrow keys work), see the price, Continue puts it
// in the cart and opens the cart, where the time and address are chosen. Lab staff go to their own booking form.
function quickBook(form) {
  if (!form) return;
  const total = form.querySelector('#qb-total');
  form.addEventListener('change', (e) => {
    if (e.target.name !== 'qb') return;
    total.textContent = money(Number(e.target.dataset.price));
    if (!REDUCED()) total.animate([{ opacity: 0.4, transform: 'translate3d(0, 3px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 180, easing: EASE });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = form.qb.value;
    if (isAdmin()) { go(`#/admin/new?item=${encodeURIComponent(id)}`); return; }
    addToCart(id);
    go('#/cart');
  });
}

// Phones: the swipe rows also get previous / next buttons, so moving through them never needs a swipe
const railNav = (what) => html`<span class="rail-nav"><button class="icon-btn rail-prev" type="button" aria-label="Previous ${what}" disabled>${icon('chevron')}</button><button class="icon-btn rail-next" type="button" aria-label="Next ${what}">${icon('chevron')}</button></span>`;
function rail(el) {
  const nav = el.closest('.container')?.querySelector('.rail-nav'); if (!nav) return;
  const [prev, next] = nav.querySelectorAll('button');
  const step = () => { const c = el.firstElementChild; return c ? c.getBoundingClientRect().width + parseFloat(getComputedStyle(el).columnGap || 0) : el.clientWidth; };
  let raf = 0;
  const sync = () => { raf = 0; const max = el.scrollWidth - el.clientWidth - 2; prev.disabled = el.scrollLeft <= 2; next.disabled = el.scrollLeft >= max; };
  el.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(sync); }, { passive: true });
  prev.addEventListener('click', () => el.scrollBy({ left: -step(), behavior: REDUCED() ? 'auto' : 'smooth' }));
  next.addEventListener('click', () => el.scrollBy({ left: step(), behavior: REDUCED() ? 'auto' : 'smooth' }));
  sync();
}

// While the dark hero is under the header, the header turns dark and joins it; past the hero it goes back to
// frosted white. Returns the clean-up for when the page is left.
function heroHeader(hero) {
  const b = document.body;
  if (!hero || !('IntersectionObserver' in window)) return () => {};
  // the phone's status bar takes the header's colour, so it changes with it
  const bar = document.querySelector('meta[name="theme-color"]');
  const set = (on) => { b.classList.toggle('on-hero', on); bar?.setAttribute('content', on ? '#134e4a' : '#ffffff'); };
  set(true);
  const h = document.getElementById('site-header')?.offsetHeight || 60;
  const io = new IntersectionObserver(([e]) => set(e.isIntersecting), { rootMargin: `-${h}px 0px 0px 0px` });
  io.observe(hero);
  return () => { io.disconnect(); set(false); };
}

// The ring and the two small cards around the booking form drift a few pixels toward the mouse, a little depth.
// The form itself stays still, so nothing you are about to click moves. Mouse only; off for reduced motion.
function drift(hero) {
  const stage = hero?.querySelector('.hero-book');
  if (!stage || REDUCED() || !FINE()) return;
  let raf = 0;
  hero.addEventListener('pointermove', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const r = stage.getBoundingClientRect();
      const x = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2 + 240)));
      const y = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2 + 240)));
      stage.style.setProperty('--dx', x.toFixed(3)); stage.style.setProperty('--dy', y.toFixed(3));
    });
  });
  hero.addEventListener('pointerleave', () => { stage.style.setProperty('--dx', '0'); stage.style.setProperty('--dy', '0'); });
}

// The hero's numbers count up once, quickly, from zero to their real value ("25,000+" keeps its comma and plus)
// Scroll: every card, tile and heading animates once, when it is itself on screen (not when its section's top edge
// arrives, which on a phone is long before the cards below it). Items that arrive together ripple, top-left first.
// The CSS says how ([data-rv]); this only says when. Without IntersectionObserver nothing is hidden.
const TARGETS = {
  proof: [['.proof-item', 'rise']],
  finder: [['.section-head', 'rise'], ['.finder-tab', 'left'], ['#fp', 'rise']],
  offers: [['.offer-card', 'rise']],
  packages: [['.section-head', 'rise'], ['.pkg-card', 'rise']],
  how: [['.section-head', 'rise'], ['.how-steps li', 'rise']],
  gallery: [['.section-head', 'rise'], ['.gal-grid li', 'wipe'], ['.gal-maps', 'fade']],
  partner: [['.partner-panel', 'rise'], ['.partner-stats', 'fade'], ['.partner-accr li', 'pop']],
  cats: [['.section-head', 'rise'], ['.cat-tile', 'pop']],
  faq: [['.faq-side', 'fade'], ['.faq-item', 'rise'], ['.faq-labs', 'slide']],
};
const STEP = { left: 45, pop: 50, rise: 80, wipe: 90, fade: 60, slide: 80 };
function reveals(root, { seen }) {
  const items = [];
  for (const band of root.querySelectorAll('[data-reveal]')) {
    for (const [sel, kind] of TARGETS[band.dataset.reveal] || []) {
      band.querySelectorAll(sel).forEach((el) => { el.classList.add('rv'); el.dataset.rv = kind; items.push(el); });
    }
  }
  const count = (el) => {
    if (el.matches('.proof-item') && !seen) countUp(el.querySelectorAll('.count'));
    if (el.matches('.partner-stats')) countUp(el.querySelectorAll('dd'));
  };
  if (!items.length || !('IntersectionObserver' in window)) { countUp(root.querySelectorAll('.proof .count')); return () => {}; }
  root.classList.add('reveal-ready');
  const io = new IntersectionObserver((entries) => {
    const now = entries.filter((e) => e.isIntersecting).map((e) => ({ el: e.target, r: e.boundingClientRect }))
      .sort((p, q) => (p.r.top + p.r.left * 0.5) - (q.r.top + q.r.left * 0.5));
    const seenKind = {};
    for (const { el } of now) {
      io.unobserve(el);
      const k = el.dataset.rv; const n = seenKind[k] = (seenKind[k] ?? -1) + 1;
      el.style.setProperty('--d', `${Math.min(n, 8) * STEP[k]}ms`);
      el.classList.add('in');
      count(el);
      // items further along a sideways rail never cross the screen while scrolling down, so they show with their row
      for (const sib of el.parentElement.children) {
        if (sib === el || !sib.classList.contains('rv') || sib.classList.contains('in')) continue;
        const r = sib.getBoundingClientRect();
        if (r.right > innerWidth + 1 || r.left < -1) {
          io.unobserve(sib); const m = seenKind[k] = seenKind[k] + 1;
          sib.style.setProperty('--d', `${Math.min(m, 8) * STEP[k]}ms`); sib.classList.add('in');
        }
      }
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.25 });
  items.forEach((el) => io.observe(el));
  return () => io.disconnect();
}

function countUp(els) {
  if (REDUCED()) return;
  els.forEach((el) => {
    const text = el.textContent; const m = text.match(/^(\D*)([\d,]+(?:\.\d+)?)(.*)$/);
    if (!m) return;
    const end = Number(m[2].replace(/,/g, '')); if (!end) return;
    const dp = (m[2].split('.')[1] || '').length;
    const t0 = performance.now(); const dur = 900;
    el.style.minWidth = `${el.offsetWidth}px`; // no layout shift while the digits change
    const step = (now) => {
      if (!el.isConnected) return;
      const k = Math.min(1, (now - t0) / dur); const eased = 1 - (1 - k) ** 3;
      el.textContent = k < 1 ? `${m[1]}${(end * eased).toLocaleString('en-IN', { minimumFractionDigits: dp, maximumFractionDigits: dp })}${m[3]}` : text;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// The reference lab we send specialised tests to. Their own published figures, in our words, linked back.
function partnerSection(p, s) {
  const host = (() => { try { const u = new URL(p.url); return u.protocol === 'https:' ? u.hostname.replace(/^www\./, '') : ''; } catch { return ''; } })();
  // the two figures and the accreditation names say enough; the full list lives on their website
  return html`<section class="section defer partner" data-reveal="partner" id="partner" aria-labelledby="partner-title">
    <div class="container">
      <div class="partner-panel">
        <div class="partner-copy">
          <span class="partner-eyebrow">Our reference lab partner</span>
          <h2 id="partner-title">Specialised tests, processed by ${p.name}</h2>
          <p>${p.blurb}</p>
          ${host ? html`<a class="btn btn-light btn-sm" href="${p.url}" target="_blank" rel="noopener">About ${p.name} on ${host}${icon('chevron')}</a>` : ''}
        </div>
        <div class="partner-facts">
          ${(p.stats || []).length ? html`<dl class="partner-stats">${p.stats.slice(0, 2).map((x) => html`<div><dt>${x.label}</dt><dd>${x.value}</dd></div>`)}</dl>` : ''}
          ${(p.accreditations || []).length ? html`<div class="partner-accr"><h3>Accredited by</h3>
            <ul>${p.accreditations.map((a) => html`<li title="${a.body}"><b>${a.name}</b><span class="sr-only">: ${a.body}</span></li>`)}</ul></div>` : ''}
        </div>
        <p class="partner-note">Figures and accreditations as published by ${p.legal || p.name}${host ? ` on ${host}` : ''}. ${s.lab_name} collects your sample and gives you your report.</p>
      </div>
    </div>
  </section>`;
}

// "Visit our labs", beside the FAQ: one card, a tab per lab (map, open now, address, directions)
function labsCard(labs) {
  const many = labs.length > 1;
  return html`<div class="faq-labs" id="contact" aria-labelledby="labs-title">
    <h2 id="labs-title">Visit our labs</h2>
    <p>Walk-ins welcome${many ? '' : ` at ${labs[0]?.name || 'the lab'}`}</p>
    <div class="card lab-tabs-card">
      ${many ? html`<div class="lab-tabs" role="tablist" aria-label="Our labs">${labs.map((l, i) => html`<button type="button" role="tab" id="lt-${l.id}" aria-controls="lp-${l.id}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}">${l.name}</button>`)}</div>` : ''}
      ${labs.map((l, i) => html`<div class="lab-panel" data-lab="${l.id}" id="lp-${l.id}" ${many ? html`role="tabpanel" aria-labelledby="lt-${l.id}"` : ''} ${i ? 'hidden' : ''}>
        <iframe class="map-frame" title="Map of our ${l.name} lab" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${mapsEmbed(labMapQuery(l))}"></iframe>
        <div class="lab-panel-body">
          <div class="lab-card-head"><h3>${l.name}${many ? ' lab' : ''}</h3>${openChip(l)}</div>
          <p class="lab-addr">${icon('pin')}<span>${l.address}${l.timings ? html`<small>${l.timings}</small>` : ''}</span></p>
          <div class="lab-card-actions"><a class="btn btn-outline btn-sm" href="${mapsDirections(labPlace(l))}" target="_blank" rel="noopener">${icon('pin')} Directions</a>
            ${httpsUrl(l.place_url) ? html`<a class="btn btn-ghost btn-sm" href="${httpsUrl(l.place_url)}" target="_blank" rel="noopener">Photos & reviews</a>` : ''}</div>
        </div></div>`)}
    </div></div>`;
}
function labTabs(box) {
  const tabs = [...(box?.querySelectorAll('[role=tab]') || [])];
  if (!tabs.length) return;
  const pick = (t, focus) => {
    if (t.getAttribute('aria-selected') === 'true') { if (focus) t.focus(); return; }
    tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; box.querySelector(`#${x.getAttribute('aria-controls')}`).hidden = !on; });
    box.querySelector(`#${t.getAttribute('aria-controls')}`).animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' }); // same layout, new lab: a fade says it changed
    if (focus) t.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => pick(t));
    t.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      pick(tabs[e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + d + tabs.length) % tabs.length], true);
    });
  });
}

/** "5.0 ★ from 28 Google reviews · Read them on Google Maps", when Google gives the rating but not the texts. */
const googleRatingLine = (g) => html`<p class="g-attr small muted"><b>${g.rating.toFixed(1)}</b> ★ from ${g.count.toLocaleString('en-IN')} Google review${g.count === 1 ? '' : 's'}${g.url ? html` · <a href="${g.url}" target="_blank" rel="noopener">Read them on Google Maps</a>` : ''}</p>`;

// The lab's own patient quotes (Admin → Settings → Testimonials), shown when Google reviews aren't available;
// with none, an invitation to leave a review (the section then has only the "Rate us on Google" button).
const testimonialCards = (list) => (list.length ? html`<div class="grid grid-3">${list.map((t) => html`
  <figure class="card testimonial" style="margin:0">
    <div class="stars" role="img" aria-label="${t.rating || 5} out of 5">${[1, 2, 3, 4, 5].map((n) => icon('star', n <= (t.rating || 5) ? 'on' : ''))}</div>
    <p>“${t.text}”</p>
    <figcaption class="g-author"><span class="g-initial" aria-hidden="true">${String(t.name || '?').trim().slice(0, 1).toUpperCase()}</span><b>${t.name}</b></figcaption>
  </figure>`)}</div>` : html`<p class="muted" style="margin:0">Been to our lab? Your review on Google helps other families find us.</p>`);

// ---------------------------------------------------------------------
// Live suggestions under the hero search (an ARIA combobox): type, use the arrow keys, Enter opens the test
// ---------------------------------------------------------------------
// Recent searches stay on this device only (at most 4), and one option clears them: a shared family phone
// shouldn't keep showing what someone looked up.
const RECENT = 'td_recent';
const recentList = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
const saveRecent = (list) => { try { if (list.length) localStorage.setItem(RECENT, JSON.stringify(list.slice(0, 4))); else localStorage.removeItem(RECENT); } catch { /* private mode */ } };
const remember = (entry) => saveRecent([entry, ...recentList().filter((x) => x !== entry)]);

function suggest(form) {
  const input = form.q; const list = form.querySelector('#hs-list');
  let opts = [], active = -1; // each option: { go: () => void } in the order they're shown
  const setOpen = (on) => { list.hidden = !on; input.setAttribute('aria-expanded', String(on)); document.body.classList.toggle('suggest-open', on); };
  const close = () => { setOpen(false); input.removeAttribute('aria-activedescendant'); active = -1; };
  const mark = (name, q) => { const i = name.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? name : html`${name.slice(0, i)}<mark>${name.slice(i, i + q.length)}</mark>${name.slice(i + q.length)}`; };
  const paint = () => {
    list.querySelectorAll('[role=option]').forEach((o, i) => o.setAttribute('aria-selected', i === active));
    const el = list.querySelector(`#hs-o${active}`);
    if (el) { input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); } else input.removeAttribute('aria-activedescendant');
  };
  const choose = (i) => { const o = opts[i]; if (!o) return; if (o.keepOpen) { o.go(); return; } close(); o.go(); };
  const openItem = (it) => () => { remember(`id:${it.id}`); go(itemUrl(it)); };
  const searchFor = (q) => () => { if (q) remember(`q:${q}`); go(q ? `#/tests?q=${encodeURIComponent(q)}` : '#/tests'); };
  const itemOpt = (it, q, i) => html`<div role="option" id="hs-o${i}" aria-selected="false" data-i="${i}">
    <span class="hs-ic">${icon(it.type === 'package' ? 'gift' : CATEGORY_ICON[it.category] || 'flask')}</span>
    <span class="hs-name"><b>${q ? mark(it.name, q) : it.name}</b><small>${it.type === 'package' ? 'Health package' : it.category}${needsFasting(it) ? ' · Fasting' : ''}</small></span>
    <span class="hs-price">${money(priceOf(it, store.offers).final)}</span></div>`;
  const show = (body) => { render(list, body); active = -1; input.removeAttribute('aria-activedescendant'); setOpen(true); };

  // empty box: what you looked at last, then what most people book
  const showStart = () => {
    opts = [];
    const recent = recentList().map((e) => (e.startsWith('id:') ? { it: itemById(e.slice(3)) } : { q: e.slice(2) })).filter((r) => r.it || r.q);
    const seenIds = new Set(recent.map((r) => r.it?.id));
    const popular = store.items.filter((i) => i.popular && !seenIds.has(i.id)).sort((a, b) => a.sort - b.sort).slice(0, recent.length ? 3 : 5);
    const rows = [];
    if (recent.length) {
      rows.push(html`<div role="group" aria-labelledby="hs-gr"><span class="hs-label" id="hs-gr">Recent</span>${recent.map((r) => {
        const i = opts.length;
        if (r.it) { opts.push({ go: openItem(r.it) }); return itemOpt(r.it, '', i); }
        opts.push({ go: searchFor(r.q) });
        return html`<div role="option" id="hs-o${i}" aria-selected="false" data-i="${i}"><span class="hs-ic hs-ic-plain">${icon('clock')}</span><span class="hs-name"><b>${r.q}</b></span></div>`;
      })}${(() => { const i = opts.length; opts.push({ keepOpen: true, go: () => { saveRecent([]); showStart(); input.focus(); } });
        return html`<div role="option" id="hs-o${i}" aria-selected="false" data-i="${i}" class="hs-clear">${icon('x')}<span>Clear recent searches</span></div>`; })()}</div>`);
    }
    if (popular.length) {
      rows.push(html`<div role="group" aria-labelledby="hs-gp"><span class="hs-label" id="hs-gp">Most booked</span>${popular.map((it) => {
        const i = opts.length; opts.push({ go: openItem(it) });
        return itemOpt(it, '', i);
      })}</div>`);
    }
    if (rows.length) show(rows); else close();
  };

  const update = () => {
    const q = input.value.trim();
    if (!q) { showStart(); return; }
    if (q.length < 2) { close(); return; }
    const results = searchItems(store.items, q, itemById); const shown = results.slice(0, 6);
    opts = [...shown.map(openItem), searchFor(q)].map((fn) => ({ go: fn }));
    show(html`${shown.map((it, i) => itemOpt(it, q, i))}
      <div role="option" id="hs-o${shown.length}" aria-selected="false" data-i="${shown.length}" class="hs-all">${icon('search')}<span>${results.length ? `See all ${results.length} results for “${q}”` : `Nothing matches “${q}”. Search all tests`}</span></div>`);
  };
  input.addEventListener('input', update);
  input.addEventListener('focus', () => { if (!input.value.trim()) showStart(); });
  input.addEventListener('keydown', (e) => {
    if (list.hidden) { if (e.key === 'ArrowDown') { e.preventDefault(); update(); } return; }
    const n = opts.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = (active + 1) % n; paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = active <= 0 ? n - 1 : active - 1; paint(); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); choose(active); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  form.addEventListener('submit', () => { const q = input.value.trim(); if (q) remember(`q:${q}`); close(); });
  list.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus in the box while choosing
  list.addEventListener('click', (e) => { const o = e.target.closest('[role=option]'); if (o) choose(Number(o.dataset.i)); });
  list.addEventListener('pointermove', (e) => { const o = e.target.closest('[role=option]'); if (o && Number(o.dataset.i) !== active) { active = Number(o.dataset.i); paint(); } });
  form.addEventListener('focusout', (e) => { if (!form.contains(e.relatedTarget)) close(); });
  return close;
}

// ---------------------------------------------------------------------
// "What would you like to check?": tabs (arrow keys move between them), the panel swaps in place
// ---------------------------------------------------------------------
function finderPanel(c) {
  return html`<ul class="finder-list">${c.list.slice(0, 4).map((it) => html`
    <li class="finder-row">
      <span class="hs-ic">${icon(it.type === 'package' ? 'gift' : CATEGORY_ICON[it.category] || 'flask')}</span>
      <div class="finder-name"><a href="${itemUrl(it)}">${it.name}</a>${it.description ? html`<span>${it.description}</span>` : ''}
        ${needsFasting(it) ? html`<small class="finder-fast">${icon('drop')} Fasting</small>` : ''}</div>
      ${priceBlock(it)}${cartButton(it.id)}
    </li>`)}</ul>
    <a class="finder-more" href="${c.href}">${c.key === 'popular' ? 'Browse all tests' : c.list.length > 4 ? `See all ${c.list.length} ${c.key === 'full' ? 'packages' : `${c.label.toLowerCase()} tests`}` : 'See more'} ${icon('chevron')}</a>`;
}

function finder(sec, concerns) {
  if (!sec) return;
  const tabs = [...sec.querySelectorAll('[role=tab]')]; const panel = sec.querySelector('[role=tabpanel]');
  const select = (tab, focus) => {
    if (tab.getAttribute('aria-selected') === 'true') { if (focus) tab.focus(); return; }
    tabs.forEach((t) => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    if (focus) tab.focus();
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: REDUCED() ? 'auto' : 'smooth' });
    const c = concerns.find((x) => x.key === tab.dataset.key);
    try { sessionStorage.setItem('td_concern', c.key); } catch { /* private mode */ }
    render(panel, finderPanel(c));
    panel.setAttribute('aria-labelledby', tab.id);
    panel.animate(REDUCED() ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translate3d(0, 6px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: EASE });
  };
  sec.querySelector('[role=tablist]').addEventListener('click', (e) => { const t = e.target.closest('[role=tab]'); if (t) select(t, false); });
  sec.querySelector('[role=tablist]').addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); select(tabs[(to + tabs.length) % tabs.length], true);
  });
}

// Answers built from the lab's own settings, so they stay true when the settings change
function faqs(s, { fee, alwaysFree, firstSlot, partner }) {
  const above = Number(s.free_home_collection_above);
  const labs = labsOf(s);
  return [
    ['Is home sample collection free?', alwaysFree ? `Yes. We collect from your home for free on every booking${fee ? ` (normally ₹${fee})` : ''}.`
      : above > 0 ? `It is free on bookings of ₹${above} or more${fee ? `; below that it costs ₹${fee}` : ''}.` : fee ? `Home collection costs ₹${fee}. You can also visit our lab.` : 'Choose home collection when you book, or visit our lab.'],
    ['What time can you come?', `Pick a slot when you book. The first one starts at ${firstSlot}, which suits fasting tests.`],
    ['Do I need to fast?', 'Only for some tests, and they are marked “Fasting” on this site. For those, don’t eat for 10–12 hours before the sample. Water is fine.'],
    ['How do I pay?', 'At the visit, by cash, UPI or card. Nothing is paid online, and you get a proper invoice.'],
    ['When will I get my report?', 'Most reports are ready within 24 hours. Download it from “My tests & reports” in your account; we also send it on WhatsApp.'],
    ['Can I book for my family?', 'Yes. Add family members to your account once, then choose who each test is for when you book.'],
    ...(partner ? [[`Which tests go to ${partner.name}?`, partner.blurb]] : []),
    ...(labs.length ? [['Where are your labs?', labs.map((l) => `${l.name}: ${l.address}${l.timings ? ` (${l.timings.replace(/^Open /, 'open ')})` : ''}`).join('. ') + '.']] : []),
  ];
}
