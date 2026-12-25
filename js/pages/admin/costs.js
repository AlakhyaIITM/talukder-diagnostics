// The costs window, opened after a report is uploaded (and from the booking page):
// who took the sample (me, a phlebotomist or a pharmacy collection point) and their fee for this
// booking, the materials it used, and what another lab charged. The fee is typed each time (it
// differs per booking), with this booking's profit shown above it; Service fees adds them up.
// Doctors and referrers are never paid.
import { html, money, toast, busy, modal, formData, reveal } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store, itemById } from '../../store.js';
import { labsOf, labName } from '../../labs.js';
import { SAMPLE_POINT_KINDS, categoryName } from '../../money.js';
import { billOf } from '../../stage.js';
import { suggestUse, stockOf, lowStock } from '../../inventory.js';

const who = (b, me) => b.sample_partner_id ? `partner:${b.sample_partner_id}` : b.drawn_by && b.drawn_by !== me ? `staff:${b.drawn_by}` : !b.drawn_by && b.collector_id ? `staff:${b.collector_id}` : 'me';

/** Resolves to the saved booking, or null if closed without saving. */
export async function costsDialog(b) {
  const me = store.profile?.id || null;
  const [stock, collectors, referrers, expenses, invoices] = await Promise.all([
    api.listStock().catch(() => ({ items: [], moves: [] })), api.listCollectors().catch(() => []),
    api.listReferrers().catch(() => []), api.listExpenses().catch(() => []), api.listInvoices().catch(() => []),
  ]);
  const partners = referrers.filter((r) => r.id === b.sample_partner_id || (SAMPLE_POINT_KINDS.includes(r.kind) && r.active));
  // someone who drew it but is no longer a phlebotomist still shows
  if (b.drawn_by && b.drawn_by !== me && !collectors.some((c) => c.id === b.drawn_by)) {
    const p = (await api.listCustomers().catch(() => [])).find((x) => x.id === b.drawn_by);
    if (p) collectors.push(p);
  }
  const billTotal = Number(billOf(b, invoices.find((i) => i.booking_id === b.id)).total) || 0;
  const items = stock.items.filter((i) => i.active !== false);
  const before = stock.moves.filter((m) => m.booking_id === b.id && m.reason === 'used');
  // reopened: what was saved; first time: the suggestion from the booked tests
  let used = before.length ? before.map((m) => ({ item_id: m.item_id, qty: -m.qty })) : suggestUse(b.items || [], itemById, items);
  const outside = expenses.filter((e) => e.booking_id === b.id);
  const lab = b.lab_id;
  // stock left, not counting what this booking already took
  const left = (id) => stockOf(stock.moves.filter((m) => !(m.booking_id === b.id && m.reason === 'used')), id, lab);
  const nameOf = (id) => stock.items.find((i) => i.id === id)?.name || 'Item';
  const unitOf = (id) => stock.items.find((i) => i.id === id)?.unit || 'pcs';
  const nameOfWho = (v) => { const [k, id] = v.split(':'); return k === 'partner' ? partners.find((x) => x.id === id)?.name : k === 'staff' ? collectors.find((x) => x.id === id)?.name : ''; };
  const outsideBefore = outside.reduce((s, e) => s + Number(e.amount || 0), 0);
  const current = who(b, me);
  const row = (l) => html`<li data-use="${l.item_id}">
      <span class="use-name">${nameOf(l.item_id)}<span class="muted small">${left(l.item_id)} ${unitOf(l.item_id)} left</span></span>
      <span class="stepper"><button type="button" class="icon-btn" data-step="-1" aria-label="One less ${nameOf(l.item_id)}">${icon('minus')}</button>
        <input class="input" type="number" inputmode="numeric" min="0" step="1" name="q:${l.item_id}" value="${l.qty}" aria-label="${nameOf(l.item_id)} used">
        <button type="button" class="icon-btn" data-step="1" aria-label="One more ${nameOf(l.item_id)}">${icon('plus')}</button></span></li>`;

  return new Promise((resolve) => {
    let saved = null;
    const m = modal(html`<h2>Costs for this booking</h2>
      <p class="muted small" style="margin-top:-6px">${b.patient_name} · <span translate="no">${b.booking_no}</span>${lab ? ` · ${labName(store.settings, lab)}` : ''}</p>
      <form id="costs-form" class="costs-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="co-who">Who took the sample?</label>
          <select id="co-who" name="who" class="input">
            <option value="me" ${current === 'me' ? 'selected' : ''}>Me</option>
            ${collectors.length ? html`<optgroup label="Phlebotomists">${collectors.map((c) => html`<option value="staff:${c.id}" ${current === `staff:${c.id}` ? 'selected' : ''}>${c.name}</option>`)}</optgroup>` : ''}
            ${partners.length ? html`<optgroup label="Pharmacy collection points">${partners.map((r) => html`<option value="partner:${r.id}" ${current === `partner:${r.id}` ? 'selected' : ''}>${r.name}</option>`)}</optgroup>` : ''}
          </select></div>
        <div class="field fee-field" id="co-fee-f" ${current === 'me' ? 'hidden' : ''}>
          <p class="small co-profit" id="co-profit" aria-live="polite"></p>
          <label for="co-fee"><span id="co-fee-who">${nameOfWho(current) || 'Their'}</span>’s fee for this booking (₹)</label>
          <input id="co-fee" name="fee" type="number" inputmode="decimal" min="0" step="any" value="${b.sample_fee ?? ''}" placeholder="0">
          <p class="hint">Goes to Service fees, where you pay it. They see only this amount, not the bill.</p></div>
        <fieldset class="field"><legend class="label">Materials used</legend>
          ${items.length ? html`<ul class="use-list" id="co-used">${used.map(row)}</ul>
            <div class="use-add"><label class="sr-only" for="co-add">Add another item</label>
              <select id="co-add" class="input"><option value="">+ Add another item…</option>${items.map((i) => html`<option value="${i.id}">${i.name}</option>`)}</select></div>`
          : html`<p class="small muted">No stock items yet. Add them under Money → Stock.</p>`}
        </fieldset>
        <div class="field-row">
          <div class="field"><label for="co-outside">Paid to another lab (₹) <span class="muted small">(optional)</span></label>
            <input id="co-outside" name="outside" type="number" inputmode="decimal" min="0" step="any" placeholder="0"></div>
          <div class="field"><label for="co-note">For what <span class="muted small">(optional)</span></label>
            <input id="co-note" name="outside_note" maxlength="200" autocomplete="off" placeholder="e.g. GD Labs: Vitamin D"></div>
        </div>
        ${outside.length ? html`<p class="small muted" style="margin:0">Already recorded for this booking: ${outside.map((e) => `${categoryName(e.category)} ${money(e.amount)}${e.note ? ` (${e.note})` : ''}`).join(', ')}.</p>` : ''}
        <p class="small muted" style="margin:0">Doctors and referrers are never paid: referrals are only counted.</p>
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Later</button>
          <button class="btn btn-primary" type="submit">${icon('check')} Save costs</button></div>
      </form>`, { onClose: () => resolve(saved) });
    const form = m.el.querySelector('#costs-form');
    const err = form.querySelector('.form-error');
    const list = form.querySelector('#co-used');
    // this booking's profit before the fee: bill − other lab (already recorded + typed now)
    const showProfit = () => {
      const typed = Math.max(0, Number(form.elements.outside.value) || 0);
      const out = outsideBefore + typed;
      form.querySelector('#co-profit').innerHTML = String(html`This booking: bill <b class="num">${money(billTotal)}</b>${out ? html` − other lab <b class="num">${money(out)}</b>` : ''} = profit <b class="num">${money(billTotal - out)}</b>`);
    };
    showProfit();
    form.addEventListener('input', (e) => { if (e.target.name === 'outside') showProfit(); });
    form.addEventListener('click', (e) => {
      const st = e.target.closest('[data-step]'); if (!st) return;
      const inp = st.closest('li').querySelector('input');
      inp.value = Math.max(0, (Number(inp.value) || 0) + Number(st.dataset.step));
    });
    form.addEventListener('change', (e) => {
      if (e.target.id === 'co-who') {
        const v = e.target.value;
        reveal(form.querySelector('#co-fee-f'), v !== 'me');
        form.querySelector('#co-fee-who').textContent = nameOfWho(v) || 'Their';
      }
      if (e.target.id === 'co-add' && e.target.value) {
        const id = e.target.value; e.target.value = '';
        const have = list.querySelector(`[data-use="${CSS.escape(id)}"] input`);
        if (have) { have.value = (Number(have.value) || 0) + 1; have.focus(); return; }
        const tmp = document.createElement('ul');
        tmp.innerHTML = String(row({ item_id: id, qty: 1 }));
        list.append(tmp.firstElementChild);
        list.lastElementChild.querySelector('input').focus();
      }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault(); err.hidden = true;
      const d = formData(form);
      const bad = (msg, el) => { err.textContent = msg; err.hidden = false; el?.focus(); };
      used = [...form.querySelectorAll('[data-use]')].map((li) => ({ item_id: li.dataset.use, qty: Number(li.querySelector('input').value) }));
      const wrong = used.find((l) => !(Number.isInteger(l.qty) && l.qty >= 0));
      if (wrong) return bad('Use whole numbers for the materials.', form.querySelector(`[data-use="${CSS.escape(wrong.item_id)}"] input`));
      const amount = Number(d.outside || 0);
      if (!(amount >= 0)) return bad('Enter the amount paid to the other lab.', form.elements.outside);
      const [k, id] = d.who.split(':');
      const fee = k === 'me' ? null : String(d.fee ?? '').trim();
      if (k !== 'me' && (fee === '' || !(Number(fee) >= 0))) return bad(`Enter ${nameOfWho(d.who) || 'their'}’s fee for this booking (0 if none).`, form.elements.fee);
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Saving…');
      try {
        saved = await api.saveBookingCosts(b.id, {
          drawn_by: k === 'staff' ? id : k === 'me' ? me : null, sample_partner_id: k === 'partner' ? id : null,
          used: used.filter((l) => l.qty > 0), outside: amount, outside_note: d.outside_note, fee: fee === null ? null : Number(fee),
        });
        // a reminder when this took something below its mark
        const after = await api.listStock().catch(() => null);
        const low = after ? lowStock(after.items, after.moves, labsOf(store.settings)).filter((x) => x.lab === lab && used.some((l) => l.qty > 0 && l.item_id === x.item.id)) : [];
        toast(low.length ? `Costs saved · running low: ${low.map((x) => `${x.item.name} (${x.left} left)`).join(', ')}` : 'Costs saved');
        m.close();
      } catch (ex) { busy(btn, false); bad(ex.message); }
    });
  });
}
