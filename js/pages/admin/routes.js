// Admin: home-collection routes — pick a day and lab, give each home visit to a phlebotomist, set the order, open it in Google Maps.
// Also where phlebotomists are added: each gets a login and sees only the visits given to them.
import { html, render, $, money, todayISO, addDays, fmtDate, toast, statusBadge, modal, busy, rowSaving, saving, formData } from '../../ui.js';
import { icon } from '../../icons.js';
import { api } from '../../api/index.js';
import { store } from '../../store.js';
import { setTitle } from '../../nav.js';
import { shell, testsText } from './shared.js';
import { labsOf, labById, placeOf, routeLinks, mapsSearch, labPlace } from '../../labs.js';

const OPEN = ['pending', 'confirmed'];
/** A collector's stops in route order; unordered ones (just assigned) go last by time. */
export const byRoute = (a, b) => (a.route_order ?? 1e9) - (b.route_order ?? 1e9) || (a.slot_time || '').localeCompare(b.slot_time || '');

export default async function routesPage(root, ctx) {
  setTitle('Routes · Admin');
  const q = ctx.query || new URLSearchParams();
  const s = store.settings;
  const labs = labsOf(s);
  const today = todayISO();
  const st = { date: q.get('date') || today, lab: q.get('lab') ?? (labs.length > 1 ? labs[0].id : '') };
  if (st.lab && !labById(s, st.lab)) st.lab = '';

  let [bookings, collectors] = await Promise.all([api.listBookings(), api.listCollectors()]);

  render(root, shell('routes', 'Home visits', html`
    <div class="filter-bar card card-pad routes-bar">
      <div class="chips" role="group" aria-label="Day">
        <button type="button" class="chip" data-day="${today}">Today</button>
        <button type="button" class="chip" data-day="${addDays(today, 1)}">Tomorrow</button>
      </div>
      <label class="sr-only" for="rt-date">Date</label><input id="rt-date" class="input" type="date" value="${st.date}">
      ${labs.length > 1 ? html`<label class="sr-only" for="rt-lab">Lab</label><select id="rt-lab" class="input">
        <option value="">All labs</option>${labs.map((l) => html`<option value="${l.id}" ${l.id === st.lab ? 'selected' : ''}>${l.name}</option>`)}</select>` : ''}
    </div>
    <div id="rt-body"></div>
    <section class="admin-section" aria-labelledby="h-phlebs"><h2 class="section-sub" id="h-phlebs">Phlebotomists</h2><div id="rt-phlebs"></div></section>`,
  html`<button class="btn btn-primary btn-sm" data-add-phleb>${icon('plus')} Add phlebotomist</button>`));

  const drawPhlebs = () => render($('#rt-phlebs', root), collectors.length ? html`<ul class="phleb-list" id="phleb-list">${collectors.map((c) => html`<li data-phleb="${c.id}">
      <b>${c.name}</b> <span class="muted small">+91 ${c.phone}${labById(s, c.lab_id) ? ` · ${labById(s, c.lab_id).name}` : ''}</span></li>`)}</ul>
    <p class="muted small">They log in on this website with their phone and password, and see only the visits you give them, plus their own samples and fees. To change one, open <a href="#/admin/customers">Patients</a>.</p>`
    : html`<p class="muted small">None yet. <b>Add phlebotomist</b> gives them a login.</p>`);
  drawPhlebs();
  const addPhleb = () => new Promise((resolve) => {
    let made = null;
    const m = modal(html`<h2>Add a phlebotomist</h2>
      <form id="phleb-form" novalidate>
        <div class="form-error" role="alert" hidden></div>
        <div class="field"><label for="ph-name">Name</label><input id="ph-name" name="name" required autocomplete="off" maxlength="80" placeholder="e.g. Alakhya Sarkar"></div>
        <div class="field-row">
          <div class="field"><label for="ph-phone">Mobile number</label><input id="ph-phone" name="phone" type="tel" inputmode="numeric" autocomplete="off" required></div>
          <div class="field"><label for="ph-pass">First password</label><input id="ph-pass" name="password" type="text" autocomplete="off" minlength="8" required>
            <p class="hint">Give it to them; they can change it after logging in.</p></div>
        </div>
        ${labs.length > 1 ? html`<div class="field"><label for="ph-lab">Works from</label><select id="ph-lab" name="lab_id" class="input">${labs.map((l) => html`<option value="${l.id}">${l.name}</option>`)}</select></div>` : ''}
        <div class="row-end"><button type="button" class="btn btn-ghost" data-close>Cancel</button><button class="btn btn-primary" type="submit">${icon('check')} Add</button></div>
      </form>`, { onClose: () => resolve(made) });
    const form = m.el.querySelector('#phleb-form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(form);
      const btn = form.querySelector('[type=submit]'); busy(btn, true, 'Adding…');
      try { made = await api.createPhlebotomist({ name: d.name, phone: d.phone, password: d.password, lab_id: d.lab_id || labs[0]?.id || '' }); toast(`${made.name} added. They log in with +91 ${made.phone}`); m.close(); }
      catch (ex) { busy(btn, false); const err = form.querySelector('.form-error'); err.textContent = ex.message; err.hidden = false; }
    });
  });
  root.querySelector('[data-add-phleb]').addEventListener('click', async () => {
    if (await addPhleb()) { collectors = await api.listCollectors(); drawPhlebs(); draw(); }
  });

  const body = $('#rt-body', root);

  const draw = () => {
    root.querySelectorAll('[data-day]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.day === st.date)); b.classList.toggle('active', b.dataset.day === st.date); });
    $('#rt-date', root).value = st.date;
    const visits = bookings.filter((b) => b.collection_type === 'home' && b.slot_date === st.date && b.status !== 'cancelled' && (!st.lab || b.lab_id === st.lab));
    const unassigned = visits.filter((b) => !b.collector_id && OPEN.includes(b.status)).sort((a, b) => (a.slot_time || '').localeCompare(b.slot_time || ''));
    // collectors of this lab, plus anyone from another lab who already has stops here today
    const crew = collectors.filter((c) => !st.lab || c.lab_id === st.lab || visits.some((b) => b.collector_id === c.id));
    const lab = labById(s, st.lab) || labs[0];
    const dayLabel = st.date === today ? 'Today' : st.date === addDays(today, 1) ? 'Tomorrow' : fmtDate(st.date, { weekday: 'long', day: 'numeric', month: 'short' });

    const assignSelect = (b) => html`<label class="sr-only" for="as-${b.id}">Assign ${b.booking_no}</label>
      <select id="as-${b.id}" class="input assign-select" data-assign="${b.id}"><option value="">Assign to…</option>
        ${crew.map((c) => html`<option value="${c.id}">${c.name}</option>`)}</select>`;
    const stopCard = (b, i, list, c) => html`<li class="stop ${OPEN.includes(b.status) ? '' : 'stop-done'}" data-stop="${b.id}">
      <span class="stop-no num" aria-hidden="true">${c ? i + 1 : icon('home')}</span>
      <div class="stop-main">
        <div class="row-between"><a class="strong-link" href="#/admin/booking/${b.id}" translate="no">${b.booking_no}</a>${statusBadge(b.status)}</div>
        <b>${b.patient_name}</b>
        <span class="muted small stop-when">${icon('clock')} ${b.slot_time || 'No time set'} · <a href="tel:+91${b.phone}">+91 ${b.phone}</a></span>
        <div class="small">${b.address} <a href="${mapsSearch(placeOf(b))}" target="_blank" rel="noopener">Map</a>${b.lat != null ? html` <span class="mini-tag">${icon('pin')} exact</span>` : ''}</div>
        <div class="small muted">${testsText(b, 3)} · ${money(b.total)}${!st.lab && labById(s, b.lab_id) ? ` · ${labById(s, b.lab_id).name}` : ''}</div>
        ${b.collected_at ? html`<div class="small ok">${icon('check')} Collected${b.amount_collected != null ? ` · ${money(b.amount_collected)}` : ''}${b.collected_mode ? ` (${b.collected_mode})` : ''}</div>` : ''}
      </div>
      ${(c && OPEN.includes(b.status)) || (!c && crew.length) ? html`<div class="stop-actions">
        ${c ? html`
          <button class="icon-btn" data-move="-1" data-id="${b.id}" ${i === 0 ? 'disabled' : ''} aria-label="Move ${b.booking_no} up">${icon('chevron', 'up')}</button>
          <button class="icon-btn" data-move="1" data-id="${b.id}" ${i === list.length - 1 ? 'disabled' : ''} aria-label="Move ${b.booking_no} down">${icon('chevron', 'down')}</button>
          <button class="icon-btn" data-unassign="${b.id}" aria-label="Take ${b.booking_no} off ${c.name}’s route">${icon('x')}</button>` : ''}
        ${!c ? assignSelect(b) : ''}
      </div>` : ''}
    </li>`;

    render(body, html`
      <p class="muted small result-line" aria-live="polite">${dayLabel}: ${visits.length} home visit${visits.length === 1 ? '' : 's'}${unassigned.length ? `, ${unassigned.length} not assigned` : ''}.</p>
      ${!collectors.length ? html`<div class="notice">${icon('users')} No phlebotomists yet. <b>Add phlebotomist</b> (top right) gives them a login.</div>` : ''}

      <section class="admin-section" aria-labelledby="h-unassigned">
        <h2 class="section-sub" id="h-unassigned">Not assigned · ${unassigned.length}</h2>
        ${unassigned.length ? html`<ul class="stop-list">${unassigned.map((b, i, l) => stopCard(b, i, l, null))}</ul>`
          : html`<p class="muted small">${visits.length ? 'Every home visit has a phlebotomist.' : 'No home visits for this day.'}</p>`}
      </section>

      ${crew.map((c) => {
        const stops = visits.filter((b) => b.collector_id === c.id).sort(byRoute);
        const open = stops.filter((b) => OPEN.includes(b.status));
        const start = labById(s, c.lab_id) || lab;
        const links = open.length ? routeLinks(start ? labPlace(start) : '', open.map(placeOf)) : [];
        return html`<section class="admin-section card card-pad collector-route" data-collector="${c.id}" aria-label="${c.name}’s route">
          <div class="row-between"><div><h2 class="section-sub" style="margin:0">${c.name}</h2>
            <span class="muted small">${labById(s, c.lab_id) ? `${labById(s, c.lab_id).name} · ` : ''}${stops.length} stop${stops.length === 1 ? '' : 's'}${stops.length - open.length ? `, ${stops.length - open.length} done` : ''} · <a href="tel:+91${c.phone}">+91 ${c.phone}</a></span></div>
            <div class="row" style="gap:6px">${links.map((l) => html`<a class="btn btn-sm btn-outline" href="${l.url}" target="_blank" rel="noopener">${icon('pin')} ${links.length > 1 ? `Stops ${l.from}–${l.to}` : 'Open route in Maps'}</a>`)}</div></div>
          ${stops.length ? html`<ol class="stop-list">${stops.map((b, i, l) => stopCard(b, i, l, c))}</ol>` : html`<p class="muted small" style="margin-bottom:0">Nothing assigned for this day.</p>`}
        </section>`;
      })}`);
  };
  draw();

  const refresh = async () => { bookings = await api.listBookings(); draw(); };
  const routeOf = (cid) => bookings.filter((b) => b.collector_id === cid && b.slot_date === st.date && b.collection_type === 'home' && OPEN.includes(b.status)).sort(byRoute);
  const save = async (ids, cid, msg) => {
    try { await api.setRoute(ids, cid); if (msg) toast(msg); } catch (ex) { toast(ex.message, 'error'); }
    await refresh();
  };
  const setQuery = () => history.replaceState(null, '', `#/admin/routes?date=${st.date}${st.lab ? `&lab=${st.lab}` : ''}`);

  root.addEventListener('click', async (e) => {
    const day = e.target.closest('[data-day]'); if (day) { st.date = day.dataset.day; setQuery(); draw(); return; }
    const mv = e.target.closest('[data-move]');
    if (mv) {
      const b = bookings.find((x) => x.id === mv.dataset.id);
      const ids = routeOf(b.collector_id).map((x) => x.id);
      const i = ids.indexOf(b.id), j = i + Number(mv.dataset.move);
      if (j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j], ids[i]];
      const row = mv.closest('[data-stop]'); row?.classList.add('is-saving'); row?.setAttribute('aria-busy', 'true');
      await save(ids, b.collector_id);
      root.querySelector(`[data-stop="${b.id}"] [data-move="${mv.dataset.move}"]`)?.focus();
      return;
    }
    const un = e.target.closest('[data-unassign]');
    if (un) {
      const b = bookings.find((x) => x.id === un.dataset.unassign);
      const rest = routeOf(b.collector_id).filter((x) => x.id !== b.id).map((x) => x.id);
      rowSaving(un);
      try { await api.setRoute([b.id], null); if (rest.length) await api.setRoute(rest, b.collector_id); toast(`${b.booking_no} is not assigned now`); }
      catch (ex) { toast(ex.message, 'error'); }
      await refresh();
    }
  });
  root.addEventListener('change', async (e) => {
    if (e.target.id === 'rt-date') { if (e.target.value) { st.date = e.target.value; setQuery(); draw(); } return; }
    if (e.target.id === 'rt-lab') { st.lab = e.target.value; setQuery(); draw(); return; }
    const sel = e.target.closest('[data-assign]');
    if (sel && sel.value) {
      const c = collectors.find((x) => x.id === sel.value);
      saving(sel, 'Adding…');
      await save([...routeOf(c.id).map((x) => x.id), sel.dataset.assign], c.id, `Added to ${c.name}’s route`);
    }
  });
}
