// Admin panel router: #/admin/<section>[/<id>]
const SECTIONS = {
  '': () => import('./dashboard.js'),
  bookings: () => import('./bookings.js'),
  booking: () => import('./booking.js'),
  reports: () => import('./reports.js'),
  invoices: () => import('./invoices.js'),
  routes: () => import('./routes.js'),
  new: () => import('./walkin.js'),
  tests: () => import('./catalog.js'),
  offers: () => import('./offers.js'),
  customers: () => import('./customers.js'),
  referrals: () => import('./referrals.js'),
  settings: () => import('./settings.js'),
};

export default async function adminPage(app, ctx) {
  const [section = '', id] = (ctx.params.rest || '').split('/');
  const load = SECTIONS[section];
  const root = document.createElement('div'); // own element so listeners leave with the page
  app.append(root);
  if (!load) { root.innerHTML = '<div class="container empty"><h2>Page not found</h2><a class="btn btn-primary" href="#/admin">Admin home</a></div>'; return; }
  const mod = await load();
  return mod.default(root, { ...ctx, id });
}
