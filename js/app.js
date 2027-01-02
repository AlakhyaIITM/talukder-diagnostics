// App shell: router, header, footer, floating buttons.
import { api } from './api/index.js';
import { store, loadBase, subscribe, notify, toggleCart, cartItems, isAdmin, isCollector, inCart } from './store.js';
import { html, render, $, money, toast, waLink, esc, closeAllModals, trapTab, phonesOf, fmtPhone, swapFx, raw, moveFrom, offsetShare, reducedMotion, EASE_OUT, EASE_DRAWER } from './ui.js';
import { icon } from './icons.js';
import { labsOf, labPlace, mapsDirections, labsOpenState } from './labs.js';
import { reviewLabs, httpsUrl, applyJsonLd } from './reviews.js';
import { refreshCartButtons } from './components.js';
import { cartTotals, homeIsFree } from './pricing.js';
import { go, setTitle } from './nav.js';
import { registerWorker, syncPush, turnOff } from './push.js';

// ---------------------------------------------------------------------
// Routes: path pattern → page module. Pages export default (root, ctx).
// guard: 'auth' = must be logged in, 'admin' = admin only, 'collector' = sample collectors (and admins)
// ---------------------------------------------------------------------
const ROUTES = [
  { path: '/', page: () => import('./pages/home.js') },
  { path: '/tests', page: () => import('./pages/tests.js') },
  { path: '/packages', page: () => import('./pages/packages.js') },
  { path: '/test/:id', page: () => import('./pages/item.js') },
  { path: '/offers', page: () => import('./pages/offers.js') },
  { path: '/contact', page: () => import('./pages/contact.js') },
  { path: '/privacy', page: () => import('./pages/legal.js') },
  { path: '/terms', page: () => import('./pages/legal.js') },
  { path: '/grievance', page: () => import('./pages/legal.js') },
  { path: '/cart', page: () => import('./pages/cart.js') },
  { path: '/login', page: () => import('./pages/auth.js') },
  { path: '/register', page: () => import('./pages/auth.js') },
  { path: '/checkout', page: () => import('./pages/checkout.js'), guard: 'auth' },
  { path: '/booked/:id', page: () => import('./pages/booked.js'), guard: 'auth' },
  { path: '/account/*', page: () => import('./pages/account.js'), guard: 'auth' },
  { path: '/admin/*', page: () => import('./pages/admin/index.js'), guard: 'admin' },
  { path: '/invoice/:id', page: () => import('./pages/invoice.js'), guard: 'auth' },
  { path: '/collector', page: () => import('./pages/collector.js'), guard: 'collector' },
];

const NAV = [
  ['#/tests', 'All tests'],
  ['#/packages', 'Health packages'],
  ['#/offers', 'Offers'],
  ['#/contact', 'Contact'],
];
const NAV_ICON = { '#/tests': 'flask', '#/packages': 'heart', '#/offers': 'tag', '#/contact': 'pin' };

function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { path: path.replace(/\/+$/, '') || '/', query: new URLSearchParams(qs || '') };
}

function match(path) {
  const segs = path.split('/').filter(Boolean);
  for (const r of ROUTES) {
    const rs = r.path.split('/').filter(Boolean);
    const params = {};
    let ok = true;
    for (let i = 0; i < rs.length; i++) {
      if (rs[i] === '*') { params.rest = segs.slice(i).join('/'); break; } // '*' matches zero or more segments
      if (segs[i] === undefined) { ok = false; break; }
      if (rs[i].startsWith(':')) params[rs[i].slice(1)] = decodeURIComponent(segs[i]);
      else if (rs[i] !== segs[i]) { ok = false; break; }
    }
    if (ok && !rs.includes('*') && segs.length !== rs.length) ok = false;
    if (ok) return { route: r, params };
  }
  return null;
}


let cleanup = null;
let navToken = 0;
async function router() {
  const token = ++navToken;
  const { path, query } = parseHash();
  const root = $('#app');
  closeMenus();
  closeAllModals(); // a dialog must not outlive its page
  if (typeof cleanup === 'function') { try { cleanup(); } catch { /* ignore */ } }
  cleanup = null;

  const m = match(path);
  const done = () => { document.body.dataset.nav = `${Date.now()}-${token}`; }; // lets automated tests know the page finished rendering
  if (!m) { render(root, notFound()); setTitle('Page not found'); done(); return; }
  if (m.route.guard && !store.profile) { go(`#/login?next=${encodeURIComponent('#' + path + (query.toString() ? `?${query}` : ''))}`); return; }
  if (m.route.guard === 'collector' && !isAdmin() && !isCollector()) { render(root, html`<div class="container empty"><h2>For our phlebotomists</h2><p>This page shows the visits given to our phlebotomists.</p><a class="btn btn-primary" href="#/account">My bookings</a></div>`); done(); return; }
  // admins don't shop or keep customer bookings: cart/checkout go to the walk-in form, account pages (except Profile) to the panel
  if (isAdmin() && /^\/(cart|checkout)$/.test(path)) { go('#/admin/new'); return; }
  if (isAdmin() && /^\/account(\/(?!profile)|$)/.test(path)) { go('#/admin'); return; }
  if (m.route.guard === 'admin' && !isAdmin()) { render(root, html`<div class="container empty"><h2>Admins only</h2><p>This area is for lab staff.</p><a class="btn btn-primary" href="#/">Go home</a></div>`); done(); return; }

  // the page's shape stands in until the page draws itself (shown only if loading takes over 300ms)
  render(root, skeleton(path));
  // pages that draw into root replace it; pages that add their own box drop it as soon as the box has content
  const sk = root.firstElementChild;
  const drop = () => { if (!sk.isConnected || [...root.children].some((c) => c !== sk && !c.contains(sk) && c.childNodes.length)) { sk.remove(); mo.disconnect(); } };
  const mo = new MutationObserver(drop); mo.observe(root, { childList: true, subtree: true });
  try {
    const mod = await m.route.page();
    if (token !== navToken) { mo.disconnect(); return; }
    cleanup = await mod.default(root, { params: m.params, query, path });
    mo.disconnect(); if (token === navToken) sk.remove(); // loaded: never leave it behind
  } catch (e) {
    console.error(e);
    if (token !== navToken) return;
    const off = !navigator.onLine;
    render(root, html`<div class="container empty"><h2>${off ? 'This page needs a connection' : 'Something went wrong'}</h2>
      <p>${off ? 'It opens by itself when you’re back online.' : e.message}</p><button class="btn btn-primary" data-retry>${off ? 'Try again' : 'Reload'}</button></div>`);
    $('[data-retry]', root)?.addEventListener('click', () => location.reload());
    if (off) addEventListener('online', () => { if (token === navToken) router(); }, { once: true });
  }
  if (token === navToken) {
    done();
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    highlightNav(path);
    document.body.classList.toggle('in-admin', path.startsWith('/admin')); // staff tool: slim header, no site footer
    renderFloating();
    renderFooter(); // the "Not sure which test?" band shows on customer pages only
  }
}

const notFound = () => html`<div class="container empty"><h2>Page not found</h2><p>The page you’re looking for doesn’t exist.</p><a class="btn btn-primary" href="#/">Go to home</a></div>`;

// ---------------------------------------------------------------------
// Header / footer / floating
// ---------------------------------------------------------------------
const initials = (n) => (n || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();

function renderHeader() {
  const s = store.settings; const p = store.profile; const n = store.cart.length;
  const phone = phonesOf(s)[0];
  const userArea = p
    ? html`<div class="user-menu" id="user-menu">
        <button class="user-chip" data-toggle-user aria-expanded="false"><span class="avatar" aria-hidden="true">${initials(p.name)}</span><span class="user-first">${p.name.split(' ')[0] || 'Account'}</span><span class="sr-only"> – account menu</span></button>
        <div class="user-dropdown">
          ${isAdmin() ? html`<a href="#/admin">${icon('grid')} Admin panel</a><a href="#/admin/new">${icon('plus')} New booking</a>` : ''}
          ${isCollector() ? html`<a href="#/collector">${icon('pin')} My visits</a>` : ''}
          ${isAdmin() ? '' : html`<a href="#/account">${icon('calendar')} My bookings</a>
          <a href="#/account/tests">${icon('file')} My tests & reports</a>
          <a href="#/account/family">${icon('users')} Family members</a>`}
          <a href="#/account/profile">${icon('user')} Profile</a>
          <button data-logout>${icon('logout')} Log out</button>
        </div></div>`
    : html`<a class="header-login" href="#/login">Log in</a>`;
  render($('#site-header'), html`
    <div class="container header-inner">
      <a class="brand" href="#/">
        <img src="assets/logo.svg" alt="" width="58" height="36">
        <span class="brand-name" translate="no">${s.lab_name}<small>Pathology & Blood Tests</small></span>
      </a>
      <nav class="nav" aria-label="Main">${NAV.map(([h, t]) => html`<a href="${h}">${t}</a>`)}</nav>
      <div class="header-actions">
        ${phone ? headerCall(s, phone) : ''}
        ${isAdmin() || isCollector() ? '' : html`<a class="cart-btn" href="#/cart" aria-label="Cart, ${n} items">${icon('cart')}${n ? html`<span class="cart-count">${n}</span>` : ''}</a>`}
        ${userArea}
        ${isAdmin() ? html`<a class="btn btn-primary btn-sm header-cta header-admin" href="#/admin" aria-label="Admin panel">${icon('grid')}<span>Admin panel</span></a>`
          : html`<a class="btn btn-primary btn-sm header-cta" href="#/tests">Book a test</a>`}
        <button class="menu-btn" data-open-menu aria-label="Open menu">${icon('menu')}</button>
      </div>
    </div>
    <div class="mobile-nav" id="mobile-nav" data-close-menu>
      <div class="mobile-nav-panel" role="dialog" aria-label="Menu">
        <div class="mnav-head"><span>Menu</span><button class="mnav-close" data-close-btn aria-label="Close menu">${icon('x')}</button></div>
        <nav class="mnav-links" aria-label="Menu">
          <a href="#/">${icon('home')}<span>Home</span></a>
          ${NAV.map(([h, t]) => html`<a href="${h}">${icon(NAV_ICON[h] || 'chevron')}<span>${t}</span></a>`)}
          ${isAdmin() || isCollector() ? '' : html`<a href="#/cart">${icon('cart')}<span>Cart</span>${n ? html`<b class="mnav-count">${n}</b>` : ''}</a>`}
        </nav>
        <div class="mnav-group">
          <span class="mnav-label">${p ? `Signed in as ${p.name.split(' ')[0] || 'you'}` : 'Your account'}</span>
          ${p ? html`
            ${isAdmin() ? html`<a href="#/admin">Admin panel</a><a href="#/admin/new">New booking</a>` : ''}
            ${isCollector() ? html`<a href="#/collector">My visits</a>` : ''}
            ${isAdmin() ? '' : html`<a href="#/account">My bookings</a>
            <a href="#/account/tests">My tests & reports</a>
            <a href="#/account/family">Family members</a>`}
            <a href="#/account/profile">Profile</a>
            <a href="#/" data-logout>Log out</a>`
          : html`<a href="#/login">Log in</a><a href="#/register">Create account</a>`}
        </div>
        <div class="mnav-contact">
          ${phonesOf(s).map((ph) => html`<a class="btn btn-ghost" href="tel:+91${ph}">${icon('phone')} ${fmtPhone(ph)}</a>`)}
          <a class="btn btn-wa" href="${waLink(s.whatsapp, `Hello ${s.lab_name}, I want to book a test.`)}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp us</a>
        </div>
      </div>
    </div>`);
  highlightNav(parseHash().path);
}

// "● Open now · till 9 PM" over the phone number: whether a call will be answered, at a glance
function headerCall(s, phone) {
  const st = labsOpenState(s);
  return html`<a class="header-call" href="tel:+91${phone}">
    ${st ? html`<span class="hdr-state ${st.open ? 'is-open' : ''}"><span class="open-dot" aria-hidden="true"></span>${st.label}</span>` : ''}
    <span class="hdr-phone">${icon('phone')}${fmtPhone(phone)}</span></a>`;
}

function highlightNav(path) {
  document.querySelectorAll('.nav a, .mnav-links a').forEach((a) => {
    const h = a.getAttribute('href')?.replace(/^#/, '');
    a.classList.toggle('active', h && h !== '/' && (path === h || path.startsWith(h + '/')));
  });
}

function renderFooter() {
  const s = store.settings; const labs = labsOf(s); const p = store.profile;
  const wa = waLink(s.whatsapp, `Hello ${s.lab_name}, I want to book a test.`);
  const phone = phonesOf(s)[0]; const st = labsOpenState(s);
  const staff = isAdmin() || /^\/(admin|invoice|collector)/.test(parseHash().path);
  render($('#site-footer'), html`
    <div class="container">
      ${staff ? '' : html`<div class="footer-cta">
        <div>
          <h2>Not sure which test you need?</h2>
          <p>Call or WhatsApp us. We’ll suggest the right tests and book the home visit for you.${st ? html` <span class="hdr-state ${st.open ? 'is-open' : ''}"><span class="open-dot" aria-hidden="true"></span>${st.label}</span>` : ''}</p>
        </div>
        <div class="footer-cta-actions">
          ${phone ? html`<a class="btn btn-light btn-lg" href="tel:+91${phone}">${icon('phone')} Call ${fmtPhone(phone)}</a>` : ''}
          <a class="btn btn-wa btn-lg" href="${wa}" target="_blank" rel="noopener">${icon('whatsapp')} WhatsApp us</a>
          <a class="btn btn-glass btn-lg" href="#/checkout?rx=1">${icon('file')} Book with a prescription</a>
        </div>
      </div>`}
      ${isCollector() ? '' : html`<div class="footer-top">
        <div class="footer-about">
          <a class="brand" href="#/"><img src="assets/logo.svg" alt="" width="58" height="36"><span class="brand-name" translate="no">${s.lab_name}<small>Pathology & Blood Tests</small></span></a>
          <p>${s.tagline}</p>
          ${s.accreditation ? html`<p class="footer-accr">${icon('shield')}<span>${s.accreditation}</span></p>` : ''}
          <ul class="footer-perks"><li>${icon('home')} Home collection${homeIsFree(s, 0) ? ' free' : ''}</li><li>${icon('rupee')} Pay at visit</li><li>${icon('file')} Reports on WhatsApp</li></ul>
        </div>
        <div class="footer-col"><h2 class="footer-title">Explore</h2><ul>
          ${NAV.map(([h, t]) => html`<li><a href="${h}">${t}</a></li>`)}
        </ul></div>
        <div class="footer-col"><h2 class="footer-title">Your account</h2><ul>
          ${isAdmin() ? html`<li><a href="#/admin">Admin panel</a></li>` : html`
          <li><a href="#/account">My bookings</a></li>
          <li><a href="#/account/tests">My tests & reports</a></li>
          <li><a href="#/account/family">Family members</a></li>`}
          ${p ? '' : html`<li><a href="#/login">Log in</a></li>`}
        </ul></div>
        <div class="footer-col"><h2 class="footer-title">Contact</h2><ul>
          ${phonesOf(s).map((ph) => html`<li><a href="tel:+91${ph}">${fmtPhone(ph)}</a></li>`)}
          <li><a href="${wa}" target="_blank" rel="noopener">WhatsApp us</a></li>
          ${s.email ? html`<li><a href="mailto:${s.email}">${s.email}</a></li>` : ''}
          ${reviewLabs(s).map((l) => html`<li><a href="${httpsUrl(l.review_url)}" target="_blank" rel="noopener" data-review>${reviewLabs(s).length > 1 ? `Rate ${l.name} on Google` : 'Rate us on Google'}</a></li>`)}
        </ul></div>
      </div>`}
      <div class="footer-labs">${labs.map((l) => html`
        <div class="footer-lab">
          ${icon('pin')}
          <div><b>${l.name}${labs.length > 1 ? ' lab' : ''}</b><span>${l.address}</span>${l.timings ? html`<span>${l.timings}</span>` : ''}</div>
          <a href="${mapsDirections(labPlace(l))}" target="_blank" rel="noopener">Directions<span class="sr-only"> to our ${l.name} lab</span></a>
        </div>`)}
      </div>
      <div class="footer-bottom">
        <span>© ${new Date().getFullYear()} ${s.legal_name || s.lab_name}</span>
        <nav class="footer-legal" aria-label="Legal"><a href="#/privacy">Privacy policy</a><a href="#/terms">Terms &amp; cancellation</a><a href="#/grievance">Complaints &amp; your data</a></nav>
        ${s.reg_no ? html`<span>${s.reg_no}</span>` : ''}
        <span>Pay at visit · No online payment needed</span>
      </div>
      ${maker()}
    </div>`);
  applyJsonLd(s); // schema.org data for Google, kept in step with the settings
}

// the site's maker, at the foot of every page
const MAKER = { name: 'Alakhya Sarkar', github: 'https://github.com/alakhyaiitm', linkedin: 'https://www.linkedin.com/in/alakhya-sarkar/' };
const GH = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.26 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>';
const IN = '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05a3.74 3.74 0 0 1 3.37-1.85c3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z"/></svg>';
function maker() {
  return html`<div class="maker" translate="no">
    <a class="maker-card" href="${MAKER.linkedin}" target="_blank" rel="noopener">
      <span class="maker-mark" aria-hidden="true">AS</span>
      <span class="maker-text"><span class="maker-label">Designed &amp; built by</span><span class="maker-name">${MAKER.name}</span></span>
    </a>
    <span class="maker-links">
      <a class="maker-link" href="${MAKER.github}" target="_blank" rel="noopener" aria-label="${MAKER.name} on GitHub">${raw(GH)}</a>
      <a class="maker-link" href="${MAKER.linkedin}" target="_blank" rel="noopener" aria-label="${MAKER.name} on LinkedIn">${raw(IN)}</a>
    </span>
  </div>`;
}

function renderFloating() {
  const { path } = parseHash();
  const s = store.settings;
  const items = cartItems();
  const hideBar = !items.length || isAdmin() || /^\/(cart|checkout|login|register|booked|privacy|terms|grievance)/.test(path) || path.startsWith('/admin') || path.startsWith('/invoice');
  document.body.classList.toggle('has-cart-bar', !hideBar);
  let bar = '';
  if (!hideBar) {
    const t = cartTotals(items, store.offers, null, s, 'lab');
    bar = html`<div class="cart-bar" role="region" aria-label="Cart">
      <div><b>${items.length} test${items.length > 1 ? 's' : ''} · ${money(t.total)}</b><span>${homeIsFree(s, t.total) ? 'Home collection FREE · ' : ''}Pay at visit</span></div>
      <a class="btn btn-primary btn-sm" href="#/cart">View cart ${icon('chevron')}</a></div>`;
  }
  const staff = isAdmin() || /^\/(admin|invoice|collector)/.test(path);
  const wa = staff ? '' /* staff pages: the chat bubble would cover their buttons */ : html`<a class="wa-float" href="${waLink(s.whatsapp, `Hello ${s.lab_name}, I have a question.`)}" target="_blank" rel="noopener" aria-label="Chat on WhatsApp">${icon('whatsapp')}</a>`;
  // Phones, on the pages where people browse: one row in thumb reach (call, WhatsApp, reports, and Book or the cart).
  // Reports: patients mostly come back for a report, so it is one tap away (log in first if needed).
  // It stands in for the chat bubble and the cart bar there; the CSS shows it only on narrow screens.
  const dockOn = !staff && /^\/($|tests|packages|test\/|offers|contact)/.test(path);
  document.body.classList.toggle('has-dock', dockOn);
  let dock = '';
  if (dockOn) {
    const phone = phonesOf(s)[0] || s.phone;
    const t = items.length ? cartTotals(items, store.offers, null, s, 'lab') : null;
    dock = html`<nav class="dock" aria-label="Quick actions">
      ${phone ? html`<a class="dock-btn" href="tel:+91${phone}">${icon('phone')}<span>Call</span></a>` : ''}
      <a class="dock-btn" href="${waLink(s.whatsapp, `Hello ${s.lab_name}, I want to book a test.`)}" target="_blank" rel="noopener">${icon('whatsapp')}<span>WhatsApp</span></a>
      <a class="dock-btn" href="${store.profile ? '#/account/tests' : `#/login?next=${encodeURIComponent('#/account/tests')}`}">${icon('file')}<span>Reports</span></a>
      ${t ? html`<a class="dock-main" href="#/cart"><span><b>${items.length} test${items.length > 1 ? 's' : ''} · ${money(t.total)}</b><small>View cart</small></span>${icon('chevron')}</a>`
        : html`<a class="dock-main" href="#/tests"><span><b>Book a test</b><small>${homeIsFree(s, 0) ? 'Free home visit' : 'Home visit'}</small></span>${icon('chevron')}</a>`}
    </nav>`;
  }
  const was = document.querySelector('#floating .dock-main b')?.textContent;
  const barWas = document.querySelector('#floating .cart-bar b')?.textContent;
  render($('#floating'), html`${bar}${wa}${dock}`);
  const main = document.querySelector('#floating .dock-main');
  if (was && main && main.querySelector('b').textContent !== was) swapFx(main.firstElementChild); // the cart line changed: show it, don't flicker
  // the cart bar rises in only when it first appears; after that a new total crossfades (no replay on every add or page)
  const cbar = document.querySelector('#floating .cart-bar');
  if (cbar && barWas == null) cbar.classList.add('enter');
  else if (cbar && cbar.querySelector('b').textContent !== barWas) swapFx(cbar.firstElementChild);
}

function renderDemoBanner() {
  const el = $('#demo-banner');
  if (api.mode !== 'demo') { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<b>Demo mode</b> — sample data, saved only in this browser.
    Admin: <code>9999999999</code> / <code>admin123</code> · Customer: <code>9876543210</code> / <code>demo123</code>
    <button class="link-btn" data-reset-demo>Reset demo data</button>`;
}

// The phone menu slides in from the right edge and back out to it, always from where it is right now:
// closing it while it opens, or opening it again while it closes, turns it around without a jump.
function slideMenu(nav, open) {
  const panel = nav.querySelector('.mobile-nav-panel');
  const onScreen = nav.classList.contains('open') || nav.classList.contains('closing');
  nav.classList.toggle('open', open); nav.classList.toggle('closing', !open);
  const reduce = reducedMotion();
  if (open && !onScreen) { // from hidden: start at the edge
    [nav, panel].forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    nav.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: EASE_OUT, fill: 'forwards' });
    if (!reduce) panel.animate([{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 260, easing: EASE_DRAWER, fill: 'forwards' });
    return;
  }
  const share = offsetShare(panel, 'x'); // how far out it is now
  const ms = Math.max(120, Math.round(open ? 260 * share : 200 * (1 - share)));
  if (!reduce) moveFrom(panel, { transform: open ? 'none' : 'translateX(100%)' }, { duration: ms, easing: open ? EASE_DRAWER : EASE_OUT });
  const fade = moveFrom(nav, { opacity: open ? 1 : 0 }, { duration: open ? 150 : ms });
  // hidden once fully out; a reopen cancels this animation, so a stale close never hides it
  if (!open) fade.finished.then(() => { nav.classList.remove('closing'); [nav, panel].forEach((el) => el.getAnimations().forEach((a) => a.cancel())); }, () => {});
}

function closeMenus() {
  const nav = $('#mobile-nav');
  if (nav?.classList.contains('open')) slideMenu(nav, false);
  $('#user-menu')?.classList.remove('open');
  document.body.classList.remove('no-scroll');
}

// ---------------------------------------------------------------------
// Global events
// ---------------------------------------------------------------------
document.addEventListener('click', async (e) => {
  const t = e.target;
  if (t.closest('.skip-link')) { e.preventDefault(); $('#app').focus(); return; } // '#app' would be read as a route
  const cartBtn = t.closest('[data-cart-id]');
  if (cartBtn) {
    e.preventDefault();
    const id = cartBtn.dataset.cartId;
    const adding = !inCart(id);
    toggleCart(id);
    // say what changed and where the cart stands; the badge gives a small bump, and Android phones a tick
    const name = store.items.find((i) => i.id === id)?.name;
    const n = store.cart.length;
    toast(adding ? `${name ? `${name} added` : 'Added to cart'} · ${n} in cart` : `${name ? `${name} removed` : 'Removed from cart'}${n ? ` · ${n} left` : ''}`);
    if (adding) {
      if (matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(10);
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        $('.cart-count')?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.15)' }, { transform: 'scale(1)' }], { duration: 200, easing: 'cubic-bezier(.23, 1, .32, 1)' }); // small, so a quick second add never shows a jump
      }
    }
    return;
  }
  const copy = t.closest('[data-copy-code]');
  if (copy) {
    const code = copy.dataset.copyCode;
    try { await navigator.clipboard.writeText(code); toast(`Code ${code} copied. Paste it at checkout`); copy.classList.add('copied'); setTimeout(() => copy.classList.remove('copied'), 1600); }
    catch { toast(`Your code: ${code}`); }
    return;
  }
  if (t.closest('[data-open-menu]')) { slideMenu($('#mobile-nav'), true); document.body.classList.add('no-scroll'); $('.mnav-links a')?.focus({ preventScroll: true }); return; }
  if (t.closest('[data-close-btn]')) { closeMenus(); $('[data-open-menu]')?.focus(); return; }
  if (t.closest('[data-close-menu]') && (t.id === 'mobile-nav' || t.closest('.mobile-nav-panel a'))) { closeMenus(); }
  if (t.closest('[data-toggle-user]')) { const open = $('#user-menu').classList.toggle('open'); t.closest('[data-toggle-user]').setAttribute('aria-expanded', open); return; }
  if (!t.closest('#user-menu')) $('#user-menu')?.classList.remove('open');
  if (t.closest('[data-logout]')) {
    e.preventDefault();
    await turnOff().catch(() => {}); // the next person on this phone mustn't get this person's messages
    await api.signOut();
    store.profile = null; notify();
    toast('Logged out');
    go('#/');
    return;
  }
  if (t.closest('[data-reset-demo]')) {
    if (confirm('Reset all demo data to the original sample data?')) { api.resetDemo(); localStorage.removeItem('td_cart_v1'); location.reload(); }
  }
});
document.addEventListener('keydown', (e) => {
  const nav = $('#mobile-nav'); const user = $('#user-menu');
  const navOpen = nav?.classList.contains('open'), userOpen = user?.classList.contains('open');
  if (e.key === 'Tab' && navOpen) { trapTab(e, nav); return; }
  if (e.key !== 'Escape' || $('.modal-backdrop')) return;
  closeMenus();
  if (navOpen) $('[data-open-menu]')?.focus();
  else if (userOpen) $('.user-chip')?.focus();
});

// ---------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------
// A grey outline of the page that is loading: a list for the staff pages, cards for the catalog.
function skeleton(path) {
  const n = (k, el) => Array.from({ length: k }, () => el);
  const head = html`<span class="sk sk-title"></span><span class="sk sk-line sk-w60"></span>`;
  let body;
  if (/^\/(admin|collector|invoice)/.test(path)) body = html`<span class="sk sk-bar"></span><div class="sk-rows">${n(7, html`<span class="sk sk-row"></span>`)}</div>`;
  else if (/^\/(tests|packages|offers)$/.test(path)) body = html`<span class="sk sk-bar"></span><div class="sk-grid">${n(6, html`<span class="sk sk-card"></span>`)}</div>`;
  else body = html`<div class="sk-grid">${n(3, html`<span class="sk sk-card"></span>`)}</div>`;
  return html`<div class="container page-loading sk-page" role="status"><span class="sr-only">Loading…</span>${head}${body}</div>`;
}

// No connection: a thin bar while it lasts (the saved tests and prices still open)
function netBar() {
  const bar = document.createElement('div');
  bar.id = 'net-bar'; bar.className = 'net-bar'; bar.setAttribute('role', 'status'); bar.hidden = navigator.onLine;
  bar.textContent = 'You’re offline. Saved tests and prices still open; booking needs a connection.';
  document.body.prepend(bar);
  addEventListener('offline', () => { bar.hidden = false; });
  addEventListener('online', () => { bar.hidden = true; });
}

async function boot() {
  match(parseHash().path)?.route.page().catch(() => {}); // fetch the first page's code while the data loads
  registerWorker();
  netBar();
  try {
    // a returning visitor's page draws from the saved catalog; if the fresh one differs, draw again
    // (not while they are typing, so a search box or a form never loses what was typed)
    await loadBase({ onFresh: () => { if (!document.activeElement?.matches('input, textarea, select') && !document.querySelector('.modal-backdrop')) router(); } });
  } catch (e) {
    console.error(e);
    const off = !navigator.onLine;
    render($('#app'), html`<div class="container empty"><h2>${off ? 'You’re offline' : 'Can’t connect right now'}</h2>
      <p>${off ? 'Connect to mobile data or Wi-Fi. The page opens by itself when you’re back online.' : e.message}</p>
      <button class="btn btn-primary" data-retry>Try again</button></div>`);
    $('[data-retry]')?.addEventListener('click', () => location.reload());
    if (off) addEventListener('online', () => location.reload(), { once: true });
    return;
  }
  renderDemoBanner();
  renderHeader();
  renderFooter();
  subscribe(() => { renderHeader(); renderFooter(); renderFloating(); refreshCartButtons(); });
  api.onAuthChange((p) => { store.profile = p; notify(); if (p) syncPush(p.id); });
  if (store.profile) syncPush(store.profile.id);
  // the header's edge shows only when content is under it (Apple's scroll edge, not a fixed divider)
  const edge = () => document.body.classList.toggle('scrolled', window.scrollY > 2);
  window.addEventListener('scroll', edge, { passive: true }); edge();
  window.addEventListener('hashchange', router);
  router();
}
boot();
