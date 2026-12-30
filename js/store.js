// Global app state: logged-in profile, settings, catalog, offers and cart.
import { api } from './api/index.js';
import { DEMO_MODE } from './config.js';

const CART_KEY = 'td_cart_v1';
const subs = new Set();

export const store = {
  profile: null,
  settings: {},
  items: [],
  offers: [],
  cart: JSON.parse(localStorage.getItem(CART_KEY) || '[]'), // array of item ids
  coupon: null, // offer object
};

export const notify = () => subs.forEach((fn) => fn(store));
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };

// The public catalog (tests, offers, settings: about 180 KB) is kept between visits, so a returning visitor's
// page draws at once from it while a fresh copy loads; if that copy differs, onFresh redraws. Prices are never
// trusted from it: the database prices every booking. Admins see more than the public (hidden coupons), so
// nothing is kept for them. The demo keeps its data in the browser already.
const CATALOG_KEY = 'td_catalog_v1';
const CATALOG_MAX_AGE = 7 * 864e5;
export function readCatalog(ls = globalThis.localStorage) {
  try {
    const c = JSON.parse(ls.getItem(CATALOG_KEY));
    return c && Date.now() - c.at < CATALOG_MAX_AGE && Array.isArray(c.items) && Array.isArray(c.offers) ? c : null;
  } catch { return null; }
}
export function writeCatalog(c, ls = globalThis.localStorage) {
  try { ls.setItem(CATALOG_KEY, JSON.stringify({ at: Date.now(), settings: c.settings, items: c.items, offers: c.offers })); }
  catch { /* storage full or blocked: just no cache */ }
}
const sameCatalog = (a, b) => JSON.stringify([a.settings, a.items, a.offers]) === JSON.stringify([b.settings, b.items, b.offers]);

function applyCatalog({ settings, items, offers }, { trimCart = true } = {}) {
  Object.assign(store, { settings, items, offers });
  if (trimCart) { store.cart = store.cart.filter((id) => items.some((i) => i.id === id)); persistCart(); } // drop removed tests
}

export async function loadBase({ onFresh } = {}) {
  const cached = DEMO_MODE ? null : readCatalog();
  const fresh = Promise.all([api.getSettings(), api.listItems(), api.listOffers()]).then(([settings, items, offers]) => ({ settings, items, offers }));
  if (cached) {
    // offline: open from the saved copy, with the last copy of the profile (the session itself stays)
    store.profile = await api.getProfile().catch((e) => { if (navigator.onLine) throw e; return null; });
    applyCatalog(cached, { trimCart: false }); // a stale copy mustn't empty the cart of a test added since
    fresh.then((cat) => {
      if (store.profile?.role !== 'admin') writeCatalog(cat);
      const changed = store.profile?.role === 'admin' || !sameCatalog(cat, cached);
      applyCatalog(cat);
      if (changed) { notify(); onFresh?.(); }
    }).catch(() => { /* offline: the saved copy stays */ });
    return;
  }
  const [profile, cat] = await Promise.all([api.getProfile(), fresh]);
  store.profile = profile;
  applyCatalog(cat);
  if (!DEMO_MODE && profile?.role !== 'admin') writeCatalog(cat);
}

export async function refreshCatalog() {
  const [items, offers, settings] = await Promise.all([api.listItems(), api.listOffers(), api.getSettings()]);
  Object.assign(store, { items, offers, settings });
  notify();
}

export const itemById = (id) => store.items.find((i) => i.id === id);
export const isAdmin = () => store.profile?.role === 'admin';
export const isCollector = () => store.profile?.role === 'collector';

function persistCart() { localStorage.setItem(CART_KEY, JSON.stringify(store.cart)); }

export function inCart(id) { return store.cart.includes(id); }
export function addToCart(id) { if (!inCart(id)) { store.cart.push(id); persistCart(); notify(); } }
export function removeFromCart(id) { store.cart = store.cart.filter((x) => x !== id); persistCart(); notify(); }
export function toggleCart(id) { inCart(id) ? removeFromCart(id) : addToCart(id); }
export function clearCart() { store.cart = []; setCoupon(null); persistCart(); notify(); }

// The applied coupon is remembered (by code) across reloads and the login detour.
const COUPON_KEY = 'td_coupon_v1';
export function setCoupon(offer) {
  store.coupon = offer || null;
  if (offer?.coupon_code) localStorage.setItem(COUPON_KEY, offer.coupon_code); else localStorage.removeItem(COUPON_KEY);
}
/** Re-load the remembered coupon (if any) from the server. */
export async function restoreCoupon() {
  const code = localStorage.getItem(COUPON_KEY);
  if (store.coupon || !code) return store.coupon;
  try { setCoupon(await api.getCoupon(code)); } catch { setCoupon(null); }
  return store.coupon;
}
export const cartItems = () => store.cart.map(itemById).filter(Boolean);
