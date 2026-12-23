// Printable invoice (#/invoice/:id): A4 letterhead, "Print / Save as PDF" uses the browser.
// Admins see edit, record payment, WhatsApp and delete; customers can open and print their own.
import { html, render, money, fmtDate, waLink, toast, confirmBox, busy, phonesOf, fmtPhone } from '../ui.js';
import { icon } from '../icons.js';
import { api } from '../api/index.js';
import { store, isAdmin } from '../store.js';
import { setTitle } from '../nav.js';
import { GENDER } from '../people.js';
import { rupeesInWords, invoiceMessage } from '../invoice.js';
import { paidOf, unpaidOf } from '../pricing.js';
import { labsOf } from '../labs.js';

export default async function invoicePage(app, { params }) {
  const root = document.createElement('div'); // own element so listeners leave with the page
  app.append(root);
  const admin = isAdmin();
  let inv;
  try { inv = await api.getInvoice(params.id); } catch {
    render(root, html`<div class="container empty"><h2>Invoice not found</h2><p>It may have been removed, or it belongs to another account.</p>
      <a class="btn btn-primary" href="${admin ? '#/admin/invoices' : '#/account'}">${admin ? 'All invoices' : 'My bookings'}</a></div>`);
    return;
  }

  const draw = () => {
    const s = store.settings;
    setTitle(`Invoice ${inv.invoice_no}`);
    const paid = inv.payment_status === 'paid';
    const part = !paid && paidOf(inv) > 0;
    const off = !paid && inv.written_off; // customer ghosted: closed unpaid
    const pays = inv.payments || [];
    const back = admin ? (inv.booking_id ? `#/admin/booking/${inv.booking_id}` : '#/admin/invoices') : (inv.booking_id ? `#/account/booking/${inv.booking_id}` : '#/account');
    const who = [inv.patient_age != null && inv.patient_age !== '' ? `${inv.patient_age} yrs` : '', GENDER[inv.patient_gender]].filter(Boolean).join(' · ');
    const link = `${location.origin}${location.pathname}#/invoice/${inv.id}`;
    const lineDisc = (l) => Number(l.price) - Number(l.final);
    render(root, html`<div class="container invoice-wrap">
      <div class="invoice-tools no-print">
        <a class="btn btn-ghost btn-sm" href="${back}">${icon('chevron')} Back</a>
        <div class="row" style="gap:8px">
          ${admin ? html`
            ${paid || off ? '' : html`<button class="btn btn-outline btn-sm" data-paid>${icon('check')} Record payment</button>`}
            <button class="btn btn-outline btn-sm" data-edit>${icon('edit')} Edit</button>
            ${inv.phone ? html`<a class="btn btn-wa btn-sm" href="${waLink(inv.phone, invoiceMessage(inv, s, inv.user_id ? link : ''))}" target="_blank" rel="noopener">${icon('whatsapp')} Send</a>` : ''}` : ''}
          <button class="btn btn-primary btn-sm" data-print>${icon('printer')} Print / Save PDF</button>
        </div>
      </div>

      <article class="invoice-sheet" aria-label="Invoice ${inv.invoice_no}">
        <header class="inv-head">
          <div class="inv-lab">
            <img src="assets/logo.svg" alt="" width="71" height="44">
            <div><b class="inv-lab-name">${s.lab_name}</b>
              ${labsOf(s).map((l) => html`<span>${labsOf(s).length > 1 ? `${l.name}: ` : ''}${l.address}</span>`)}
              <span>Phone ${phonesOf(s).map(fmtPhone).join(' / ') || s.phone}${s.email ? html` · ${s.email}` : ''}</span>
              ${s.reg_no ? html`<span>${s.reg_no}</span>` : ''}</div>
          </div>
          <div class="inv-title">
            <h1>Invoice</h1>
            <span class="inv-stamp ${paid ? 'paid' : off ? 'unpaid' : part ? 'part' : 'unpaid'}">${paid ? 'Paid' : off && admin ? 'Written off' : part ? 'Part paid' : 'Unpaid'}</span>
          </div>
        </header>

        <section class="inv-meta">
          <div><span class="inv-k">Billed to</span>
            <b>${inv.patient_name}</b>
            ${who ? html`<span>${who}</span>` : ''}
            ${inv.phone ? html`<span>+91 ${inv.phone}</span>` : ''}
            ${inv.collection_type === 'home' && inv.address ? html`<span>${inv.address}</span>` : ''}</div>
          <dl class="inv-facts">
            <div><dt>Invoice no.</dt><dd translate="no">${inv.invoice_no}</dd></div>
            <div><dt>Date</dt><dd>${fmtDate(inv.created_at)}</dd></div>
            ${inv.booking_no ? html`<div><dt>Booking</dt><dd translate="no">${inv.booking_no}</dd></div>` : ''}
            ${inv.slot_date ? html`<div><dt>Sample</dt><dd>${inv.collection_type === 'home' ? 'Home collection' : 'At the lab'}, ${fmtDate(inv.slot_date)}</dd></div>` : ''}
            ${inv.referred_by && inv.referred_by !== 'Self' ? html`<div><dt>Referred by</dt><dd>${inv.referred_by}</dd></div>` : ''}
          </dl>
        </section>

        <table class="inv-table">
          <thead><tr><th scope="col">#</th><th scope="col">Test</th><th scope="col" class="num">Price</th><th scope="col" class="num">Discount</th><th scope="col" class="num">Amount</th></tr></thead>
          <tbody>${inv.items.map((l, i) => html`<tr>
            <td>${i + 1}</td><td>${l.name}</td>
            <td class="num">${money(l.price)}</td>
            <td class="num">${lineDisc(l) ? `−${money(lineDisc(l))}` : '—'}</td>
            <td class="num">${money(l.final)}</td></tr>`)}</tbody>
        </table>

        <div class="inv-bottom">
          <div class="inv-words">
            <span class="inv-k">Amount in words</span>
            <b>${rupeesInWords(inv.total)}</b>
            <p class="inv-pay">${paid ? `Paid${inv.payment_mode && pays.length <= 1 ? ` by ${inv.payment_mode}` : ' in full'}. Thank you!`
              : off ? `${money(unpaidOf(inv))} was not paid.` : part ? `Balance of ${money(unpaidOf(inv))} is payable when you collect the report.` : 'Payment due at the visit: cash, UPI or card.'}</p>
            ${pays.length ? html`<table class="inv-pays"><caption class="inv-k">Payments received</caption>
              <tbody>${pays.map((p) => html`<tr><td>${fmtDate(p.paid_on)}</td><td>${p.mode}${p.note ? html`<span class="sub">${p.note}</span>` : ''}</td><td class="num">${money(p.amount)}</td></tr>`)}</tbody></table>` : ''}
          </div>
          <div class="summary inv-sum">
            <div class="summary-line"><span>Tests</span><span class="num">${money(inv.subtotal)}</span></div>
            ${Number(inv.offer_discount) ? html`<div class="summary-line discount"><span>Offer discount</span><span class="num">−${money(inv.offer_discount)}</span></div>` : ''}
            ${Number(inv.coupon_discount) ? html`<div class="summary-line discount"><span>Coupon${inv.coupon_code ? ` ${inv.coupon_code}` : ''}</span><span class="num">−${money(inv.coupon_discount)}</span></div>` : ''}
            ${Number(inv.extra_discount) ? html`<div class="summary-line discount"><span>Extra discount${inv.extra_discount_type === 'percent' ? ` (${Number(inv.extra_discount_value)}%)` : ''}${inv.discount_note ? html`<span class="sub">${inv.discount_note}</span>` : ''}</span><span class="num">−${money(inv.extra_discount)}</span></div>` : ''}
            ${inv.collection_type === 'home' ? html`<div class="summary-line"><span>Home collection</span><span class="num">${Number(inv.home_charge) ? money(inv.home_charge) : 'FREE'}</span></div>` : ''}
            <div class="summary-line total"><span>Total</span><span class="num">${money(inv.total)}</span></div>
            ${part ? html`<div class="summary-line"><span>Paid</span><span class="num">${money(paidOf(inv))}</span></div>
              <div class="summary-line due"><span>${off ? 'Unpaid' : 'Balance due'}</span><span class="num">${money(unpaidOf(inv))}</span></div>` : ''}
          </div>
        </div>

        <footer class="inv-foot">
          <p>${s.invoice_note}</p>
          ${s.pathologist ? html`<p>${s.accreditation ? `${s.accreditation} · ` : ''}${s.pathologist}</p>` : ''}
        </footer>
      </article>

      ${admin && !paidOf(inv) ? html`<p class="center no-print" style="margin-top:16px"><button class="btn btn-ghost btn-sm danger-text" data-delete>${icon('trash')} Delete this invoice</button></p>` : ''}
    </div>`);
  };
  draw();

  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-print]')) { window.print(); return; }
    if (!admin) return;
    if (t.closest('[data-edit]')) {
      const { invoiceDialog } = await import('./admin/invoice-form.js');
      const saved = await invoiceDialog({ invoice: inv });
      if (saved) { inv = saved; draw(); }
      return;
    }
    if (t.closest('[data-paid]')) {
      const { recordPaymentDialog } = await import('./admin/invoice-form.js');
      const saved = await recordPaymentDialog(inv);
      if (saved) { inv = saved; draw(); }
      return;
    }
    const del = t.closest('[data-delete]');
    if (del) {
      if (!(await confirmBox(`Delete invoice ${inv.invoice_no}? The booking can be billed again afterwards.`, { okText: 'Delete invoice', danger: true }))) return;
      busy(del, true, 'Deleting…');
      try { await api.deleteInvoice(inv.id); toast('Invoice deleted'); location.hash = inv.booking_id ? `#/admin/booking/${inv.booking_id}` : '#/admin/invoices'; }
      catch (ex) { busy(del, false); toast(ex.message, 'error'); }
    }
  });
}
