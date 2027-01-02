// Admin: customers — search, booking counts, call/WhatsApp, password reset, phlebotomist role, blacklist.
import { html, render, $, money, toast, busy, modal, fmtDate, waLink, debounce, normalizePhone, confirmBox } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store } from '../../store.js';
import { setTitle } from '../../nav.js';
import { shell, rowsPage, moreRows, growRows } from './shared.js';
import { labsOf, labById } from '../../labs.js';

/** Easy-to-read temporary password: no look-alike characters (0/O, 1/l). */
export function tempPassword(len = 8) {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  for (;;) { // letters and numbers both, as admin_reset_password() asks
    const a = new Uint32Array(len); crypto.getRandomValues(a);
    const p = [...a].map((n) => chars[n % chars.length]).join('');
    if (/[a-z]/.test(p) && /\d/.test(p)) return p;
  }
}

export default async function customersPage(root) {
  setTitle('Customers · Admin');
  const [customers, bookings] = await Promise.all([api.listCustomers(), api.listBookings()]);
  let blacklist = await api.listBlacklist().catch(() => []);
  const stats = new Map();
  for (const b of bookings) {
    if (!b.user_id) continue;
    const s = stats.get(b.user_id) || { n: 0, spent: 0, last: '' };
    s.n++; if (b.status === 'completed') s.spent += Number(b.total || 0);
    if (b.slot_date > s.last) s.last = b.slot_date;
    stats.set(b.user_id, s);
  }
  let q = '';

  render(root, shell('customers', 'Patients', html`
    <div class="filter-bar card card-pad"><div class="search-input"><span aria-hidden="true">${icon('search')}</span>
      <input id="cu-q" type="search" placeholder="Name or phone…" aria-label="Search customers" autocomplete="off" spellcheck="false"></div></div>
    <section id="cu-black"></section>
    <p class="muted small result-line" id="cu-count" aria-live="polite"></p>
    <div id="cu-list"></div>`));

  const drawBlack = () => render($('#cu-black', root), blacklist.length ? html`<details class="card card-pad black-list">
      <summary><b>Blacklisted numbers (${blacklist.length})</b> <span class="muted small">· can’t book online; staff see a warning on walk-ins</span></summary>
      <ul>${blacklist.map((x) => html`<li>
        <span><b>${x.name || 'Unknown'}</b> · <a href="tel:+91${x.phone}">+91 ${x.phone}</a>
          <span class="sub">${Number(x.amount_due) > 0 ? `${money(x.amount_due)} unpaid` : 'Missed a booking'} · since ${fmtDate(x.created_at)}${x.reason ? ` · ${x.reason}` : ''}${x.booking_id ? html` · <a href="#/admin/booking/${x.booking_id}">booking</a>` : ''}</span></span>
        <button class="btn btn-sm btn-outline" data-unblack="${x.phone}">Remove</button></li>`)}</ul></details>` : '');

  const draw = () => {
    drawBlack();
    const digits = normalizePhone(q);
    const list = customers.filter((c) => !q || (c.name || '').toLowerCase().includes(q.toLowerCase()) || (digits.length >= 3 && (c.phone || '').includes(digits)))
      .sort((a, b) => (stats.get(b.id)?.last || '').localeCompare(stats.get(a.id)?.last || ''));
    const nCol = list.filter((c) => c.role === 'collector').length;
    $('#cu-count', root).textContent = `${list.length} account${list.length === 1 ? '' : 's'}${nCol ? ` · ${nCol} phlebotomist${nCol === 1 ? '' : 's'}` : ''}`;
    render($('#cu-list', root), list.length ? html`<div class="table-wrap"><table class="table admin-table stat-rows">
      <thead><tr><th>Customer</th><th>Phone</th><th class="num">Bookings</th><th class="num">Completed value</th><th>Last visit</th><th><span class="sr-only">Actions</span></th></tr></thead>
      <tbody>${rowsPage('customers', q, list).map((c) => { const s = stats.get(c.id) || { n: 0, spent: 0, last: '' }; return html`<tr>
        <td data-label="Customer"><b>${c.name}</b>${blacklist.some((x) => x.phone === c.phone) ? html` <span class="badge st-ghosted">Blacklisted</span>` : ''}${c.role === 'collector' ? html` <span class="mini-tag role-tag">Phlebotomist${labById(store.settings, c.lab_id) ? ` · ${labById(store.settings, c.lab_id).name}` : ''}</span>` : ''}${c.address ? html`<span class="sub">${c.address}</span>` : ''}</td>
        <td data-label="Phone" class="c-wide"><a href="tel:+91${c.phone}">+91 ${c.phone}</a></td>
        <td data-label="Bookings" class="num"><a href="#/admin/bookings?status=all&q=${c.phone}">${s.n}</a></td>
        <td data-label="Completed value" class="num">${money(s.spent)}</td>
        <td data-label="Last visit">${s.last ? fmtDate(s.last) : html`<span class="muted">—</span>`}</td>
        <td class="row-actions">
          <a class="icon-btn" href="${waLink(c.phone, `Hello ${c.name}, `)}" target="_blank" rel="noopener" aria-label="WhatsApp ${c.name}">${icon('whatsapp')}</a>
          <a class="icon-btn" href="#/admin/new?phone=${c.phone}" aria-label="New booking for ${c.name}">${icon('plus')}</a>
          <button class="btn btn-sm btn-ghost" data-role="${c.id}">${c.role === 'collector' ? 'Phlebotomist…' : 'Make phlebotomist'}</button>
          <button class="btn btn-sm btn-ghost" data-reset="${c.id}" aria-label="Reset password for ${c.name}">Reset<span class="t-wide"> password</span></button>
        </td></tr>`; })}</tbody></table></div>${moreRows('customers', list)}`
      : html`<div class="empty card card-pad"><h2>No customers found</h2><p>Customers appear here when they create an account on the website.</p></div>`);
  };
  draw();

  // staff who collect samples at home log in with their own account and see their route
  const roleDialog = (c) => {
    const labs = labsOf(store.settings);
    const isCol = c.role === 'collector';
    const m = modal(html`<h2>${isCol ? 'Phlebotomist settings' : 'Make phlebotomist'}</h2>
      <p><b>${c.name}</b> (+91 ${c.phone}) ${isCol ? 'is a phlebotomist.' : 'will see the visits you give them, in order, with call, WhatsApp and Maps buttons, and their own samples and fees.'}
        Phlebotomists see nothing else: no other bookings, reports or lab notes, and they can only mark a sample taken.</p>
      <div class="field"><label for="rl-lab">Works from</label><select id="rl-lab" class="input">${labs.map((l) => html`<option value="${l.id}" ${l.id === c.lab_id ? 'selected' : ''}>${l.name}</option>`)}</select></div>
      <div class="row-end">
        ${isCol ? html`<button class="btn btn-ghost danger-text" data-demote>Make customer again</button>` : html`<button class="btn btn-ghost" data-close>Cancel</button>`}
        <button class="btn btn-primary" data-promote>${isCol ? 'Save' : 'Make phlebotomist'}</button></div>`);
    const run = async (btn, role) => {
      busy(btn, true, 'Saving…');
      try {
        const lab = m.el.querySelector('#rl-lab').value;
        await api.setRole(c.id, role, role === 'collector' ? lab : '');
        Object.assign(c, { role, lab_id: role === 'collector' ? lab : '' });
        m.close(); draw();
        toast(role === 'collector' ? `${c.name} is now a phlebotomist. They log in with their usual phone and password.` : `${c.name} is a customer again. Their open visits were unassigned.`);
      } catch (ex) { busy(btn, false); toast(ex.message, 'error'); }
    };
    m.el.querySelector('[data-promote]').addEventListener('click', (ev) => run(ev.currentTarget, 'collector'));
    m.el.querySelector('[data-demote]')?.addEventListener('click', (ev) => run(ev.currentTarget, 'customer'));
  };
  $('#cu-q', root).addEventListener('input', debounce((e) => { q = e.target.value.trim(); draw(); }, 150));

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-more-rows]')) { growRows(root, 'customers', draw); return; }
    const ub = e.target.closest('[data-unblack]');
    if (ub) {
      const x = blacklist.find((y) => y.phone === ub.dataset.unblack);
      confirmBox(`Remove +91 ${x.phone} (${x.name || 'unknown'}) from the blacklist? They will be able to book online again.`, { okText: 'Remove' }).then(async (ok) => {
        if (!ok) return;
        try { await api.removeBlacklist(x.phone); blacklist = blacklist.filter((y) => y.phone !== x.phone); draw(); toast('Removed from the blacklist'); }
        catch (ex) { toast(ex.message, 'error'); }
      });
      return;
    }
    const rl = e.target.closest('[data-role]'); if (rl) { roleDialog(customers.find((x) => x.id === rl.dataset.role)); return; }
    const r = e.target.closest('[data-reset]'); if (!r) return;
    const c = customers.find((x) => x.id === r.dataset.reset);
    const pwd = tempPassword();
    const m = modal(html`<h2>Reset password</h2>
      <p>Set a new password for <b>${c.name}</b> (+91 ${c.phone}). Use this when a customer forgets their password and messages the lab.</p>
      <div class="field"><label for="rp-pass">New password</label><input id="rp-pass" class="mono-input" value="${pwd}" minlength="8" autocomplete="off" spellcheck="false"></div>
      <div class="row-end"><button class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" data-do>Set password</button></div>`);
    m.el.querySelector('[data-do]').addEventListener('click', async (ev) => {
      const btn = ev.currentTarget; const val = m.el.querySelector('#rp-pass').value.trim();
      if (val.length < 8 || !/[A-Za-z]/.test(val) || !/\d/.test(val)) { toast('The password needs at least 8 characters, with letters and numbers', 'error'); return; }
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
