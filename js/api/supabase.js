// LIVE backend — Supabase (free tier). Database rules live in supabase/migrations/.
// makeSupabaseApi(client, config, { newClient }) builds the API around a supabase-js client.
// newClient() makes a separate client with no stored session, used to sign up a phlebotomist
// without signing the admin out.
import { normalizePhone, todayISO } from '../ui.js';
import { invoiceTotals, invoiceLines } from '../pricing.js';
import { reportBlock } from '../invoice.js';

function chk({ data, error }) {
  if (error) {
    const msg = error.message || String(error);
    if (/Invalid login credentials/i.test(msg)) throw new Error('Wrong phone number or password');
    if (/already registered|already been registered|already exists/i.test(msg)) throw new Error('The account could not be made. If you already have one, log in instead.');
    if (/row-level security|violates row-level/i.test(msg)) throw new Error('You are not allowed to do that');
    if (/referrers_fee_kind/.test(msg)) throw new Error('Only a phlebotomist or a pharmacy collection point can have a fee: doctors and labs can’t be paid');
    if (/referrers_no_pct/.test(msg)) throw new Error('Fees are per sample, never a % of the bill');
    if (error.code === 'PGRST116') throw new Error('Not found (or you are not allowed to see it)');
    throw new Error(msg);
  }
  return data;
}
// Hosted Supabase returns at most 1000 rows per request (max_rows), however large
// the .limit(). fetchAll pages through with .range() so admin lists and stats see
// every row. `build` must return a fresh, ordered query each time.
export const PAGE = 1000;
export async function fetchAll(build, page = PAGE) {
  const rows = [];
  for (let from = 0; ; from += page) {
    const chunk = chk(await build().range(from, from + page - 1)) || [];
    rows.push(...chunk);
    if (chunk.length < page) return rows;
  }
}
const clean = (o) => { const c = { ...o }; for (const k in c) if (c[k] === undefined) delete c[k]; return c; };

export function makeSupabaseApi(sb, CONFIG, { newClient = null } = {}) {
  // PHONE_LOGIN_EMAIL ('name+{phone}@domain') or, in older configs and tests, PHONE_LOGIN_DOMAIN
  const phoneEmail = (phone) => {
    const id = `${CONFIG.COUNTRY_CODE}${normalizePhone(phone)}`;
    return CONFIG.PHONE_LOGIN_EMAIL ? CONFIG.PHONE_LOGIN_EMAIL.replace('{phone}', id) : `${id}@${CONFIG.PHONE_LOGIN_DOMAIN}`;
  };

  let profileCache = null;
  const PROFILE_KEY = 'td-profile';
  const keep = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} }; // none outside a browser
  async function loadProfile() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { profileCache = null; keep.removeItem(PROFILE_KEY); return null; }
    let data;
    try { data = chk(await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle()); }
    catch (e) {
      // no signal: stay logged in with the last copy of this person's profile (the session itself is kept)
      const kept = JSON.parse(keep.getItem(PROFILE_KEY) || 'null');
      if (kept && kept.id === session.user.id && !navigator.onLine) { profileCache = kept; return kept; }
      throw e;
    }
    profileCache = data;
    if (data) keep.setItem(PROFILE_KEY, JSON.stringify(data)); else keep.removeItem(PROFILE_KEY);
    return data;
  }
  // customers read their bookings and bills through my_bookings / my_invoices, which leave out the lab's own
  // fields (notes, fees, who referred or collected); only admins read the tables themselves
  const isAdmin = async () => (profileCache ?? await loadProfile())?.role === 'admin';
  async function requireUid() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) throw new Error('Please log in first');
    return session.user.id;
  }
  return {
    mode: 'live',

    // ---------- auth ----------
    async getProfile() { return profileCache ?? loadProfile(); },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((event) => {
        if (event === 'TOKEN_REFRESHED') return;
        setTimeout(async () => cb(await loadProfile()), 0);
      });
      return () => data.subscription.unsubscribe();
    },
    async signUp({ name, phone, password }) {
      phone = normalizePhone(phone);
      const data = chk(await sb.auth.signUp({ email: phoneEmail(phone), password, options: { data: { name, phone } } }));
      if (!data.session) throw new Error('Account created, but auto-login failed. In Supabase → Authentication → Providers → Email, turn OFF "Confirm email".');
      return loadProfile();
    },
    async signIn({ phone, password }) {
      chk(await sb.auth.signInWithPassword({ email: phoneEmail(phone), password }));
      return loadProfile();
    },
    async signOut() {
      // with no connection the server call fails and supabase-js keeps the session: forget it on this phone anyway
      keep.removeItem(PROFILE_KEY);
      const r = await sb.auth.signOut().catch((error) => ({ error }));
      if (r?.error) await sb.auth.signOut({ scope: 'local' }).catch(() => {});
      profileCache = null;
    },
    /** The database checks the current password (change_my_password), not only this page. */
    async changePassword(newPassword, currentPassword) {
      chk(await sb.rpc('change_my_password', { current_password: String(currentPassword || ''), new_password: String(newPassword || '') }));
    },
    async updateProfile(patch) {
      const id = await requireUid();
      const { role, phone, id: _i, created_at, lab_id, incentive_per_sample, ...safe } = patch;
      if (safe.dob === '') safe.dob = null;
      if (!Object.keys(safe).length) return loadProfile(); // nothing the customer may change
      profileCache = chk(await sb.from('profiles').update(safe).eq('id', id).select().single());
      return profileCache;
    },

    // ---- phone notifications ----
    async savePushSubscription(sub, agent = '') {
      await requireUid();
      const j = typeof sub?.toJSON === 'function' ? sub.toJSON() : sub;
      chk(await sb.rpc('save_push_subscription', { p_endpoint: j?.endpoint || '', p_p256dh: j?.keys?.p256dh || '', p_auth: j?.keys?.auth || '', p_agent: agent }));
    },
    async deletePushSubscription(endpoint) {
      if (!endpoint) return;
      chk(await sb.from('push_subscriptions').delete().eq('endpoint', endpoint));
    },
    async setNotifyPrefs(prefs) { return this.updateProfile({ notify_prefs: prefs || {} }); },

    // ---------- live updates ----------
    /**
     * Supabase Realtime: cb({ table, type, row }) for every insert, update or delete the signed-in
     * user may see (row-level security applies). Returns a function that stops watching.
     */
    watch(tables, cb) {
      // admin-live is a private channel: the database sends each change of these tables to it (admin_live()),
      // and only admins may join it (policy on realtime.messages)
      const want = new Set(tables);
      const ch = sb.channel('admin-live', { config: { private: true } });
      ch.on('broadcast', { event: '*' }, ({ payload: p }) => {
        if (!p || !want.has(p.table)) return;
        cb({ table: p.table, type: p.operation, row: p.operation === 'DELETE' ? p.old_record : p.record });
      });
      sb.realtime.setAuth().catch(() => {}).finally(() => ch.subscribe());
      return () => { sb.removeChannel(ch); };
    },

    // ---------- settings ----------
    async getSettings() { const d = chk(await sb.from('settings').select('data').eq('id', 1).maybeSingle()); return d?.data || {}; },
    async saveSettings(patch) {
      const cur = await this.getSettings();
      const data = { ...cur, ...patch };
      chk(await sb.from('settings').upsert({ id: 1, data }));
      return data;
    },

    // ---------- catalog ----------
    async listItems({ includeInactive = false } = {}) {
      let q = sb.from('items').select('*').order('sort').order('name');
      if (!includeInactive) q = q.eq('active', true);
      return chk(await q);
    },
    async saveItem(item) {
      const row = clean({ ...item }); if (!row.id) delete row.id;
      return chk(await sb.from('items').upsert(row).select().single());
    },
    async saveItemsBulk(list) { chk(await sb.from('items').upsert(list.map(clean))); },
    async deleteItem(id) { chk(await sb.from('items').delete().eq('id', id)); },

    // ---------- offers ----------
    async listOffers({ includeAll = false } = {}) {
      let q = sb.from('offers').select('*').order('created_at', { ascending: false });
      if (!includeAll) q = q.eq('active', true);
      return chk(await q);
    },
    async getCoupon(code) {
      const data = chk(await sb.rpc('get_coupon', { code: String(code || '').trim() }));
      return (Array.isArray(data) ? data[0] : data) || null;
    },
    async saveOffer(o) {
      const row = clean({ ...o, coupon_code: o.coupon_code ? o.coupon_code.toUpperCase() : null });
      if (!row.id) delete row.id;
      chk(await sb.from('offers').upsert(row));
    },
    async deleteOffer(id) { chk(await sb.from('offers').delete().eq('id', id)); },

    // ---------- family ----------
    async listFamily() { const id = await requireUid(); return chk(await sb.from('family_members').select('*').eq('user_id', id).order('created_at')); },
    async saveFamily(m) {
      const user_id = await requireUid(); const row = clean({ ...m, user_id }); if (!row.id) delete row.id;
      return chk(await sb.from('family_members').upsert(row).select().single());
    },
    async deleteFamily(id) { chk(await sb.from('family_members').delete().eq('id', id)); },

    // ---------- consent, data requests and complaints ----------
    /** What the person just agreed to. Until the table exists on the server, the booking still goes through. */
    async recordConsent({ purpose, policy_version, guardian = false, patient_name = '' }) {
      await requireUid();
      const { error } = await sb.from('consents').insert({ purpose, policy_version, guardian, patient_name });
      if (error && !['PGRST205', '42P01'].includes(error.code)) chk({ error });
    },
    async listMyConsents() { const id = await requireUid(); return chk(await sb.from('consents').select('*').eq('user_id', id).order('created_at')); },
    async sendRequest({ kind, message = '' }) { const r = chk(await sb.rpc('send_privacy_request', { p_kind: kind, p_message: message })); return Array.isArray(r) ? r[0] : r; },
    async listMyRequests() { const id = await requireUid(); return chk(await sb.from('privacy_requests').select('*').eq('user_id', id).order('created_at', { ascending: false })); },
    async listRequests() { return fetchAll(() => sb.from('privacy_requests').select('*').order('created_at', { ascending: false }).order('id')); },
    async closeRequest(id, reply) { chk(await sb.rpc('close_privacy_request', { p_id: id, p_reply: reply })); },
    async eraseAccount(requestId, reply = '') { chk(await sb.rpc('erase_account', { p_request: requestId, p_reply: reply })); },

    // ---------- bookings ----------
    async slotCounts(date) {
      const rows = chk(await sb.rpc('slot_counts', { d: date })) || [];
      return Object.fromEntries(rows.map((r) => [r.slot_time, Number(r.n)]));
    },
    async createBooking(payload) {
      const uidNow = await requireUid();
      const isAdmin = (profileCache ?? await loadProfile())?.role === 'admin';
      const row = clean({ ...payload, user_id: isAdmin ? (payload.user_id || null) : uidNow, source: isAdmin ? (payload.source || 'walkin') : 'online' });
      if (!isAdmin) { row.status = 'pending'; for (const k of ['report_path', 'invoice_id', 'admin_notes', 'drawn_by', 'collector_id', 'route_order', 'collected_at', 'amount_collected', 'collected_mode', 'report_sent_at', 'sample_partner_id', 'costs_checked_at', 'sample_fee', 'booking_no']) delete row[k]; } // the database enforces this too
      if (isAdmin) return chk(await sb.from('bookings').insert(row).select().single());
      // a customer can't read the table, only my_bookings: insert, then read the booking back from there
      row.id = crypto.randomUUID();
      chk(await sb.from('bookings').insert(row));
      return chk(await sb.from('my_bookings').select('*').eq('id', row.id).single());
    },
    async listMyBookings() {
      const id = await requireUid();
      return chk(await sb.from('my_bookings').select('*').eq('user_id', id).order('created_at', { ascending: false }));
    },
    async listBookings() {
      return fetchAll(() => sb.from('bookings').select('*').order('created_at', { ascending: false }).order('id'));
    },
    /** Admin: the same referrer on several bookings, in one request (the trigger checks each row). */
    async setReferrer(ids, referrerId) {
      if (!ids.length) return [];
      return chk(await sb.from('bookings').update({ referrer_id: referrerId || null, updated_at: new Date().toISOString() }).in('id', ids).select());
    },
    async getBooking(id) { return chk(await sb.from(await isAdmin() ? 'bookings' : 'my_bookings').select('*').eq('id', id).single()); },
    async updateBooking(id, patch) {
      return chk(await sb.from('bookings').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id).select().single());
    },
    async cancelBooking(id) { chk(await sb.rpc('cancel_booking', { bid: id })); },
    async ghostBooking(id, { blacklist = true, reason = '' } = {}) { return chk(await sb.rpc('ghost_booking', { bid: id, add_to_blacklist: blacklist, reason: reason || '' })); },
    async noShowBooking(id, { blacklist = false, reason = '' } = {}) { return chk(await sb.rpc('no_show_booking', { bid: id, add_to_blacklist: blacklist, reason: reason || '' })); },
    async reopenBooking(id, { unblacklist = true } = {}) { return chk(await sb.rpc('reopen_booking', { bid: id, remove_from_blacklist: unblacklist })); },
    async listBlacklist() { return chk(await sb.from('blacklist').select('*').order('created_at', { ascending: false })); },
    async removeBlacklist(phone) { chk(await sb.from('blacklist').delete().eq('phone', phone)); },

    // ---------- files ----------
    // patch (e.g. { status: 'completed' }) is saved in the same update as the report path
    async uploadReport(booking, file, patch = {}) {
      // checked again by the database (report_needs_payment); asking first avoids storing a file that can't be used
      const inv = chk(await sb.from('invoices').select('total, amount_paid, payment_status, written_off').eq('booking_id', booking.id).maybeSingle());
      if (!inv || inv.payment_status !== 'paid') throw new Error(reportBlock(inv) || 'Collect the full payment before uploading the report.');
      const path = `${booking.user_id || 'walkin'}/${booking.id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
      chk(await sb.storage.from('reports').upload(path, file, { upsert: true, contentType: file.type || 'application/pdf' }));
      return this.updateBooking(booking.id, { ...patch, report_path: path, report_uploaded_at: new Date().toISOString() });
    },
    async reportUrl(booking) {
      if (!booking.report_path) return null;
      const d = chk(await sb.storage.from('reports').createSignedUrl(booking.report_path, 600));
      return d.signedUrl;
    },
    async uploadPrescription(file, booking = null) {
      const id = await requireUid();
      const path = `${booking ? booking.user_id || 'walkin' : id}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '_')}`;
      chk(await sb.storage.from('prescriptions').upload(path, file, { contentType: file.type }));
      return path;
    },
    async attachPrescription(bookingId, path) {
      return chk(await sb.rpc('attach_prescription', { bid: bookingId, path }));
    },
    async prescriptionUrl(path) {
      const d = chk(await sb.storage.from('prescriptions').createSignedUrl(path, 600));
      return d.signedUrl;
    },

    // ---------- lab photos: the public 'site' bucket, admin writes only ----------
    async uploadSitePhoto(blob) {
      const path = `photos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
      chk(await sb.storage.from('site').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }));
      return { url: sb.storage.from('site').getPublicUrl(path).data.publicUrl, path };
    },
    async deleteSitePhoto(path) {
      if (path) chk(await sb.storage.from('site').remove([path]));
    },

    // ---------- invoices ----------
    // The invoice keeps its own copy of the lines: editing a price here doesn't change the booking.
    async createInvoice(bookingId, opts = {}) {
      const b = await this.getBooking(bookingId);
      if (b.invoice_id) throw new Error('Invoice already exists for this booking');
      const lines = invoiceLines(opts.items || b.items);
      const base = {
        subtotal: lines.subtotal, offer_discount: lines.offer_discount,
        coupon_discount: Math.min(Number(b.coupon_discount) || 0, lines.subtotal - lines.offer_discount),
        home_charge: opts.home_charge ?? b.home_charge ?? 0,
        extra_discount_type: opts.extra_discount_type || 'flat', extra_discount_value: opts.extra_discount_value || 0,
      };
      const t = invoiceTotals(base);
      const res = await sb.from('invoices').insert({
        booking_id: b.id, booking_no: b.booking_no, user_id: b.user_id,
        patient_name: b.patient_name, patient_age: b.patient_age, patient_gender: b.patient_gender, phone: b.phone, address: b.address,
        collection_type: b.collection_type, slot_date: b.slot_date, referred_by: b.referred_by,
        items: lines.items, ...base, coupon_code: b.coupon_code, extra_discount: t.extra_discount, discount_note: opts.discount_note || '',
        total: t.total, payments: opts.payments || [], // the database works out amount paid and status
      }).select().single();
      if (res.error?.code === '23505') throw new Error('Invoice already exists for this booking'); // created at the same moment elsewhere
      const inv = chk(res);
      await this.updateBooking(b.id, { invoice_id: inv.id });
      return inv;
    },
    async updateInvoice(id, patch) {
      const cur = chk(await sb.from('invoices').select('*').eq('id', id).single());
      const p = { ...patch }; delete p.payment_status; delete p.payment_mode; delete p.amount_paid; // worked out from the payments
      if (p.items) Object.assign(p, invoiceLines(p.items));
      const merged = { ...cur, ...p };
      merged.coupon_discount = Math.min(Number(merged.coupon_discount) || 0, merged.subtotal - merged.offer_discount);
      const t = invoiceTotals(merged);
      return chk(await sb.from('invoices').update({ ...p, coupon_discount: merged.coupon_discount, ...t }).eq('id', id).select().single());
    },
    /** Add one payment (advance, balance…) without overwriting one saved at the same moment. */
    async addPayment(id, { amount, mode, paid_on, note = '' }) {
      return chk(await sb.rpc('add_invoice_payment', { inv: id, amount: Math.round(Number(amount) * 100) / 100, mode: mode || '', paid_on: paid_on || null, note: note || '' }));
    },
    /** Only invoices without payments can be deleted (e.g. made by mistake); payments are final. */
    async deleteInvoice(id) {
      const inv = chk(await sb.from('invoices').select('id, booking_id, amount_paid').eq('id', id).single());
      if (Number(inv.amount_paid) > 0) throw new Error('This invoice has payments, so it can’t be deleted. Payments are final.');
      chk(await sb.from('invoices').delete().eq('id', id).select('id').single());
      if (inv.booking_id) await this.updateBooking(inv.booking_id, { invoice_id: null });
    },
    async getInvoice(id) { return chk(await sb.from(await isAdmin() ? 'invoices' : 'my_invoices').select('*').eq('id', id).single()); },
    async listInvoices() { return fetchAll(() => sb.from('invoices').select('*').order('created_at', { ascending: false }).order('id')); },
    async listMyInvoices() { const id = await requireUid(); return chk(await sb.from('my_invoices').select('*').eq('user_id', id)); },

    // ---------- referrals & staff incentives ----------
    /** Anyone: active referrers' names for the checkout picker (the table itself is admin-only). */
    async listReferrerNames() { return chk(await sb.rpc('public_referrers')) || []; },
    async listReferrers() { return chk(await sb.from('referrers').select('*').order('name')); },
    async saveReferrer(r) {
      if (Number(r.incentive_pct || 0)) throw new Error('Fees are per sample, never a % of the bill');
      const row = clean({ id: r.id, kind: r.kind || 'doctor', name: String(r.name || '').trim(), place: String(r.place || '').trim(), phone: r.phone || '', fee_per_sample: Number(r.fee_per_sample || 0), active: r.active !== false });
      if (!row.id) delete row.id;
      return chk(await sb.from('referrers').upsert(row).select().single());
    },
    /** Admin: ₹ a staff member earns per sample they draw. */
    async setStaffRate(userId, rate) { return chk(await sb.from('profiles').update({ incentive_per_sample: Number(rate) || 0 }).eq('id', userId).select().single()); },
    async listPayouts() { return fetchAll(() => sb.from('payouts').select('*').order('paid_on', { ascending: false }).order('id')); },
    /** One of referrer_id / staff_id. */
    async savePayout(p) {
      return chk(await sb.from('payouts').insert(clean({ referrer_id: p.referrer_id || null, staff_id: p.staff_id || null, period_from: p.period_from, period_to: p.period_to,
        amount: Number(p.amount), paid_on: p.paid_on || undefined, mode: p.mode || '', note: (p.note || '').slice(0, 200), work_note: (p.work_note || '').slice(0, 120) })).select().single());
    },
    async deletePayout(id) { chk(await sb.from('payouts').delete().eq('id', id)); },

    // ---------- expenses, rent & salaries (admin only, by RLS) ----------
    async listExpenses() { return fetchAll(() => sb.from('expenses').select('*').order('spent_on', { ascending: false }).order('id')); },
    async saveExpense(x) {
      const row = { spent_on: x.spent_on, amount: Math.round(Number(x.amount) * 100) / 100, category: x.category || 'other', mode: String(x.mode || '').slice(0, 20), note: String(x.note || '').trim().slice(0, 200),
        booking_id: x.booking_id || null, recurring_id: x.recurring_id || null, for_month: x.recurring_id ? x.for_month : null };
      if (!(row.amount > 0)) throw new Error('Enter the amount spent');
      if (!row.spent_on) throw new Error('Enter the date');
      if (row.spent_on > todayISO()) throw new Error('The date can’t be in the future');
      return chk(await (x.id ? sb.from('expenses').update(row).eq('id', x.id) : sb.from('expenses').insert(row)).select().single());
    },
    async deleteExpense(id) { chk(await sb.from('expenses').delete().eq('id', id)); },
    async listRecurring() { return chk(await sb.from('recurring_costs').select('*').order('name')); },
    async saveRecurring(x) {
      const row = { kind: x.kind, name: String(x.name || '').trim(), staff_id: x.kind === 'salary' ? x.staff_id || null : null, lab_id: x.lab_id || '', amount: Math.round(Number(x.amount) * 100) / 100, due_day: Number(x.due_day || 5), active: x.active !== false };
      if (!(row.amount > 0)) throw new Error('Enter the monthly amount');
      return chk(await (x.id ? sb.from('recurring_costs').update(row).eq('id', x.id) : sb.from('recurring_costs').insert(row)).select().single());
    },

    // ---------- customers ----------
    /** Customers and collectors (everyone except admins). */
    // ---------- stock ----------
    async listStock() {
      const [items, moves] = await Promise.all([
        chk(await sb.from('inventory_items').select('*').order('sort').order('name')),
        fetchAll(() => sb.from('inventory_moves').select('*').order('moved_on', { ascending: false }).order('created_at', { ascending: false }).order('id')),
      ]);
      return { items, moves };
    },
    async saveStockItem(x) {
      const row = { name: String(x.name || '').trim(), kind: x.kind, use_key: String(x.use_key || '').slice(0, 20), for_tests: Array.isArray(x.for_tests) ? x.for_tests.filter(Boolean) : [],
        unit: String(x.unit || 'pcs').trim().slice(0, 20) || 'pcs', low_at: Number(x.low_at || 0), active: x.active !== false };
      if (!row.name) throw new Error('Please enter a name');
      if (!(Number.isInteger(row.low_at) && row.low_at >= 0)) throw new Error('The reminder level must be a whole number');
      if (x.id) return chk(await sb.from('inventory_items').update(row).eq('id', x.id).select().single());
      const last = chk(await sb.from('inventory_items').select('sort').order('sort', { ascending: false }).limit(1));
      return chk(await sb.from('inventory_items').insert({ ...row, sort: (last[0]?.sort || 0) + 1 }).select().single());
    },
    /** Its stock records go too (on delete cascade); expenses stay. */
    async deleteStockItem(id) {
      const gone = chk(await sb.from('inventory_items').delete().eq('id', id).select('id'));
      if (!gone.length) throw new Error('Item not found');
    },
    async addStockMove({ item_id, lab_id, qty, note = '' }) {
      const n = Number(qty);
      if (!Number.isInteger(n) || !n) throw new Error('Enter how many to add or take away');
      return chk(await sb.from('inventory_moves').insert({ item_id, lab_id, qty: n, reason: 'adjust', note: String(note).slice(0, 200) }).select().single());
    },
    async deleteStockMove(id) { chk(await sb.from('inventory_moves').delete().eq('id', id)); },
    async restock({ lab_id, lines = [], cost = 0, spent_on = todayISO(), mode = '', note = '' }) {
      if (lines.some((l) => !Number.isInteger(Number(l.qty || 0)))) throw new Error('Quantities must be whole numbers');
      return chk(await sb.rpc('restock', { lab: lab_id, lines: lines.map((l) => ({ item_id: l.item_id, qty: Number(l.qty || 0) })), cost: Number(cost) || 0, spent: spent_on, pay_mode: mode, note }));
    },
    async saveBookingCosts(id, { drawn_by = null, sample_partner_id = null, used = [], outside = 0, outside_note = '', fee = null } = {}) {
      if (used.some((l) => !Number.isInteger(Number(l.qty || 0)))) throw new Error('Quantities must be whole numbers');
      if (Number(outside) < 0) throw new Error('Amount can’t be negative');
      chk(await sb.rpc('save_booking_costs', { bid: id, drawn: drawn_by || null, partner: sample_partner_id || null, used: used.map((l) => ({ item_id: l.item_id, qty: Number(l.qty || 0) })), outside: Number(outside) || 0, outside_note, fee: fee === '' || fee == null ? null : Number(fee) }));
      return this.getBooking(id);
    },

    async listCustomers() { return fetchAll(() => sb.from('profiles').select('*').in('role', ['customer', 'collector']).order('created_at', { ascending: false }).order('id')); },
    async listCollectors() { return chk(await sb.from('profiles').select('*').eq('role', 'collector').order('name')); },
    async setRole(userId, role, labId = '') { chk(await sb.rpc('admin_set_role', { target_user: userId, new_role: role, lab: labId || '' })); },
    /** Admin: a new phlebotomist account. Signed up on a separate client, so the admin stays signed in. */
    async createPhlebotomist({ name, phone, password, lab_id = '' }) {
      phone = normalizePhone(phone);
      if (!String(name || '').trim()) throw new Error('Enter the name');
      if (!/^[0-9]{10}$/.test(phone)) throw new Error('Enter a 10-digit mobile number');
      if (String(password || '').length < 8) throw new Error('The password needs at least 8 characters');
      if (!newClient) throw new Error('Not available here');
      const other = newClient();
      const { data, error } = await other.auth.signUp({ email: phoneEmail(phone), password, options: { data: { name: String(name).trim(), phone } } });
      if (error) {
        if (/already registered|already been registered|already exists/i.test(error.message)) throw new Error('This number already has an account. Check with the phlebotomist that it is theirs, then in Patients reset its password, give it to them in person and choose “Make phlebotomist”.');
        chk({ error });
      }
      await other.auth.signOut().catch(() => {});
      if (!data?.user?.id) throw new Error('The account could not be made. Try again.');
      await this.setRole(data.user.id, 'collector', lab_id);
      return chk(await sb.from('profiles').select('*').eq('id', data.user.id).single());
    },

    // ---------- collector routes ----------
    /** Admin: these bookings go to the collector in this order (collectorId null = unassign). */
    async setRoute(ids, collectorId) { chk(await sb.rpc('set_route', { ids, collector: collectorId || null })); },
    /** Phlebotomist: own assigned visits between two dates (inclusive), only what a visit needs. */
    async listMyStops(from, to = from) { return chk(await sb.rpc('my_visits', { day_from: from, day_to: to })) || []; },
    /** Phlebotomist: own samples (with the fee for each) and the lab's payments, for a period. */
    async myEarnings(from, to) { return chk(await sb.rpc('my_earnings', { day_from: from, day_to: to })) || { samples: [], payouts: [] }; },
    async markCollected(bookingId, { amount = null, mode = '' } = {}) {
      chk(await sb.rpc('collector_mark_collected', { bid: bookingId, amount: amount === '' ? null : amount, mode: mode || '' }));
    },
    async adminResetPassword(userId, newPassword) { chk(await sb.rpc('admin_reset_password', { target_user: userId, new_password: newPassword })); },
  };
}
