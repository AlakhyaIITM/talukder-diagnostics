// Admin: customers — search, booking counts, call/WhatsApp, password reset.
import { html, render, $, money, toast, busy, modal, fmtDate, waLink, debounce, normalizePhone } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store } from '../../store.js';
import { setTitle } from '../../nav.js';
import { shell } from './shared.js';

/** Easy-to-read temporary password: no look-alike characters (0/O, 1/l). */
export function tempPassword(len = 8) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const a = new Uint32Array(len); crypto.getRandomValues(a);
  return [...a].map((n) => chars[n % chars.length]).join('');
}

export default async function customersPage(root) {
  setTitle('Customers · Admin');
  const [customers, bookings] = await Promise.all([api.listCustomers(), api.listBookings()]);
  const stats = new Map();
  for (const b of bookings) {
    if (!b.user_id) continue;
    const s = stats.get(b.user_id) || { n: 0, spent: 0, last: '' };
    s.n++; if (b.status === 'completed') s.spent += Number(b.total || 0);
    if (b.slot_date > s.last) s.last = b.slot_date;
    stats.set(b.user_id, s);
  }
  let q = '';

  render(root, shell('customers', 'Customers', html`
    <div class="filter-bar card card-pad"><div class="search-input"><span aria-hidden="true">${icon('search')}</span>
      <input id="cu-q" type="search" placeholder="Name or phone…" aria-label="Search customers" autocomplete="off" spellcheck="false"></div></div>
    <p class="muted small result-line" id="cu-count" aria-live="polite"></p>
    <div id="cu-list"></div>`));

  const draw = () => {
    const digits = normalizePhone(q);
    const list = customers.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase()) || (digits.length >= 3 && c.phone.includes(digits)))
      .sort((a, b) => (stats.get(b.id)?.last || '').localeCompare(stats.get(a.id)?.last || ''));
    $('#cu-count', root).textContent = `${list.length} customer${list.length === 1 ? '' : 's'}`;
    render($('#cu-list', root), list.length ? html`<div class="table-wrap"><table class="table admin-table">
      <thead><tr><th>Customer</th><th>Phone</th><th class="num">Bookings</th><th class="num">Completed value</th><th>Last visit</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${list.map((c) => { const s = stats.get(c.id) || { n: 0, spent: 0, last: '' }; return html`<tr>
        <td data-label="Customer"><b>${c.name}</b>${c.address ? html`<span class="sub">${c.address}</span>` : ''}</td>
        <td data-label="Phone"><a href="tel:+91${c.phone}">+91 ${c.phone}</a></td>
        <td data-label="Bookings" class="num"><a href="#/admin/bookings?status=all&q=${c.phone}">${s.n}</a></td>
        <td data-label="Completed value" class="num">${money(s.spent)}</td>
        <td data-label="Last visit">${s.last ? fmtDate(s.last) : html`<span class="muted">—</span>`}</td>
        <td class="row-actions">
          <a class="icon-btn" href="${waLink(c.phone, `Hello ${c.name}, `)}" target="_blank" rel="noopener" aria-label="WhatsApp ${c.name}">${icon('whatsapp')}</a>
          <a class="icon-btn" href="#/admin/new?phone=${c.phone}" aria-label="New booking for ${c.name}">${icon('plus')}</a>
          <button class="btn btn-sm btn-ghost" data-reset="${c.id}">Reset password</button>
        </td></tr>`; })}</tbody></table></div>`
      : html`<div class="empty card card-pad"><h2>No customers found</h2><p>Customers appear here when they create an account on the website.</p></div>`);
  };
  draw();
  $('#cu-q', root).addEventListener('input', debounce((e) => { q = e.target.value.trim(); draw(); }, 150));

  root.addEventListener('click', (e) => {
    const r = e.target.closest('[data-reset]'); if (!r) return;
    const c = customers.find((x) => x.id === r.dataset.reset);
    const pwd = tempPassword();
    const m = modal(html`<h2>Reset password</h2>
      <p>Set a new password for <b>${c.name}</b> (+91 ${c.phone}). Use this when a customer forgets their password and messages the lab.</p>
      <div class="field"><label for="rp-pass">New password</label><input id="rp-pass" class="mono-input" value="${pwd}" minlength="6" autocomplete="off" spellcheck="false"></div>
      <div class="row-end"><button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-do>Set password</button></div>`);
    m.el.querySelector('[data-do]').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget; const val = m.el.querySelector('#rp-pass').value.trim();
      if (val.length < 6) { toast('Password must be at least 6 characters', 'error'); return; }
      busy(btn, true, 'Saving…');
      try {
        await api.adminResetPassword(c.id, val);
        const msg = `Hello ${c.name}, your password for the ${store.settings.lab_name} website has been reset.\nLogin: +91 ${c.phone}\nNew password: ${val}\nPlease change it from Profile after logging in.`;
        render(m.el.querySelector('.modal-body'), html`<h2>Password updated</h2>
          <p>Send the new password to ${c.name}:</p>
          <div class="stack"><a class="btn btn-wa btn-block" href="${waLink(c.phone, msg)}" target="_blank" rel="noopener">${icon('whatsapp')} Send on WhatsApp</a>
          <button class="btn btn-ghost btn-block" data-close>Done</button></div>`);
        toast('Password updated');
      } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
    });
  });
}
