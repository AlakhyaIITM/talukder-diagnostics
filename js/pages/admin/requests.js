// Admin: data requests and complaints from patients (sent on #/grievance). Reply within 48 hours, settle within a month.
import { html, render, toast, busy, fmtDate, fmtPhone, confirmBox, emptyState } from '../../ui.js';
import { api } from '../../api/index.js';
import { setTitle } from '../../nav.js';
import { REQUEST_KINDS } from '../../legal.js';
import { shell } from './shared.js';

const DAY = 864e5;
const due = (r) => new Date(new Date(r.created_at).getTime() + 30 * DAY);

export default async function requestsPage(root) {
  setTitle('Requests · Admin');
  let list = await api.listRequests();
  const card = (r) => html`<li class="card card-pad" data-id="${r.id}">
    <p><b>${REQUEST_KINDS[r.kind]}</b> <span class="muted small" translate="no">${r.request_no}</span></p>
    <p class="small">${r.name || 'Patient'}${r.phone ? html` · <a href="tel:+91${r.phone}">${fmtPhone(r.phone)}</a>` : ''} · received ${fmtDate(r.created_at)}</p>
    ${r.message ? html`<p class="legal-msg">${r.message}</p>` : ''}
    ${r.status === 'done' ? html`<p class="small muted">Closed ${fmtDate(r.closed_at)}${r.reply ? `: ${r.reply}` : ''}</p>` : html`
      <p class="notice ${due(r) < new Date() ? 'notice-bad' : 'notice-warn'} small">Settle by ${fmtDate(due(r))}</p>
      <div class="field"><label for="rp-${r.id}">Reply (the patient sees this)</label><textarea id="rp-${r.id}" rows="2" maxlength="2000"></textarea></div>
      <div class="row"><button class="btn btn-primary btn-sm" data-close>Reply and close</button>
      ${r.kind === 'delete' && r.user_id ? html`<button class="btn btn-ghost btn-sm danger-text" data-erase>Delete this account</button>` : ''}</div>`}</li>`;
  const draw = () => {
    const open = list.filter((r) => r.status !== 'done'); const done = list.filter((r) => r.status === 'done');
    render(root, shell('requests', 'Requests', html`<p class="muted">Data requests and complaints. Reply within 48 hours and settle each within a month.</p>
      ${open.length ? html`<ul class="legal-requests">${open.map(card)}</ul>` : emptyState('No open requests.')}
      ${done.length ? html`<h2>Closed</h2><ul class="legal-requests">${done.map(card)}</ul>` : ''}`));
  };
  draw();
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-close], [data-erase]'); if (!btn) return;
    const li = btn.closest('[data-id]'); const reply = li.querySelector('textarea').value.trim();
    const erase = btn.matches('[data-erase]');
    if (erase && !(await confirmBox('Delete this patient’s login, profile, family members and saved location? This can’t be undone. Bookings, bills and reports stay in the lab’s records.', { okText: 'Delete account', danger: true }))) return;
    if (!erase && !reply) { toast('Write a short reply first', 'error'); li.querySelector('textarea').focus(); return; }
    busy(btn, true, 'Saving…');
    try {
      if (erase) await api.eraseAccount(li.dataset.id, reply); else await api.closeRequest(li.dataset.id, reply);
      toast(erase ? 'Account deleted' : 'Request closed');
      list = await api.listRequests(); draw();
    } catch (ex) { toast(ex.message, 'error'); busy(btn, false); }
  });
}
