import { html, render, debounce, emptyState } from '../ui.js';
import { icon } from '../icons.js';
import { store, itemById } from '../store.js';
import { itemCard, sortCategories } from '../components.js';
import { priceOf } from '../pricing.js';
import { searchItems } from '../search.js';
import { setTitle } from '../nav.js';

const SORTS = { relevance: 'Most popular', low: 'Price: low to high', high: 'Price: high to low', name: 'Name A–Z' };

export default function testsPage(root, { query }) {
  setTitle('All tests');
  const state = {
    q: query.get('q') || '',
    cat: query.get('cat') || '',
    type: query.get('type') || 'all',
    sort: query.get('sort') || 'relevance',
  };
  const all = store.items;
  const cats = sortCategories(new Set(all.filter((i) => i.type === 'test').map((i) => i.category)));

  render(root, html`
    <div class="container">
      <div class="page-head"><h1>Book a blood test</h1><p>${all.filter((i) => i.type === 'test').length} tests and ${all.filter((i) => i.type === 'package').length} health packages · Free home collection · Pay at visit</p></div>
      <div class="toolbar" style="margin-top:16px">
        <label class="search-box">${icon('search')}<input id="q" name="q" type="search" placeholder="Search, e.g. sugar, thyroid, vitamin…" value="${state.q}" aria-label="Search tests" autocomplete="off" spellcheck="false" enterkeyhint="search"></label>
        <select class="input" id="sort" aria-label="Sort results">${Object.entries(SORTS).map(([k, v]) => html`<option value="${k}" ${state.sort === k ? 'selected' : ''}>${v}</option>`)}</select>
      </div>
      <div class="segmented" id="types" role="tablist" aria-label="Show" style="margin-bottom:12px">
        ${[['all', 'All'], ['test', 'Tests'], ['package', 'Packages']].map(([k, v]) => html`<button data-type="${k}" role="tab" aria-selected="${state.type === k}">${v}</button>`)}
      </div>
      <div class="chips-scroll" id="cats" aria-label="Category">
        <button class="chip ${!state.cat ? 'active' : ''}" data-cat="">All categories</button>
        ${cats.map((c) => html`<button class="chip ${state.cat === c ? 'active' : ''}" data-cat="${c}">${c} <span class="chip-count">${all.filter((i) => i.category === c).length}</span></button>`)}
      </div>
      <p class="muted small" id="count" style="margin:8px 0 12px"></p>
      <div class="item-list" id="results"></div>
    </div>`);

  const results = root.querySelector('#results');
  const count = root.querySelector('#count');

  function apply() {
    let list = all;
    if (state.type !== 'all') list = list.filter((i) => i.type === state.type);
    if (state.cat) list = list.filter((i) => i.category === state.cat);
    list = searchItems(list, state.q, itemById);
    const price = (i) => priceOf(i, store.offers).final;
    if (state.sort === 'low') list = [...list].sort((a, b) => price(a) - price(b));
    else if (state.sort === 'high') list = [...list].sort((a, b) => price(b) - price(a));
    else if (state.sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    else if (!state.q) list = [...list].sort((a, b) => (b.popular - a.popular) || (a.type === b.type ? a.sort - b.sort : a.type === 'package' ? -1 : 1));

    count.textContent = `${list.length} result${list.length === 1 ? '' : 's'}${state.q ? ` for “${state.q}”` : ''}${state.cat ? ` in ${state.cat}` : ''}`;
    render(results, list.length ? html`${list.map(itemCard)}` : emptyState(
      html`<b>No tests found.</b><br>Can’t find your test? We do many more — just ask us.`,
      html`<a class="btn btn-wa" href="#/contact">${icon('whatsapp')} Ask on WhatsApp</a>`));

    // keep the URL shareable without re-rendering the page
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat) p.set('cat', state.cat);
    if (state.type !== 'all') p.set('type', state.type);
    if (state.sort !== 'relevance') p.set('sort', state.sort);
    history.replaceState(null, '', `#/tests${p.toString() ? '?' + p : ''}`);
  }

  root.querySelector('#q').addEventListener('input', debounce((e) => { state.q = e.target.value.trim(); apply(); }, 150));
  root.querySelector('#sort').addEventListener('change', (e) => { state.sort = e.target.value; apply(); });
  root.querySelector('#types').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]'); if (!b) return;
    state.type = b.dataset.type;
    root.querySelectorAll('#types [data-type]').forEach((c) => c.setAttribute('aria-selected', c === b));
    apply();
  });
  root.querySelector('#cats').addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]'); if (!b) return;
    state.cat = b.dataset.cat;
    root.querySelectorAll('#cats .chip').forEach((c) => c.classList.toggle('active', c === b));
    apply();
  });
  apply();
}
