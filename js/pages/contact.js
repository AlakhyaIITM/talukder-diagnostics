import { html, render } from '../ui.js';
import { store } from '../store.js';
import { contactBlock } from '../components.js';
import { setTitle } from '../nav.js';

export default function contactPage(root) {
  setTitle('Contact us');
  const s = store.settings;
  render(root, html`
    <div class="container">
      <div class="page-head"><h1>Contact us</h1><p>Call, WhatsApp or walk in — we’re happy to help you choose the right test.</p></div>
      <div style="margin-top:18px">${contactBlock(s)}</div>
      <div class="grid grid-3" style="margin-top:18px">
        <div class="card card-pad"><h3>Home collection</h3><p class="muted" style="margin:0">Book online or on WhatsApp. Our phlebotomist visits between ${(s.slots?.[0] || '').split('–')[0].trim()} and ${(s.slots?.[s.slots.length - 1] || '').split('–')[1]?.trim() || 'evening'}.</p></div>
        <div class="card card-pad"><h3>Reports</h3><p class="muted" style="margin:0">Log in to your account to download reports. Most reports are ready within 24 hours.</p></div>
        <div class="card card-pad"><h3>Pathologist</h3><p class="muted" style="margin:0">${s.pathologist || ''}<br>${s.reg_no || ''}</p></div>
      </div>
    </div>`);
}
