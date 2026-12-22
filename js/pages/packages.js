import { html, render } from '../ui.js';
import { store } from '../store.js';
import { packageCard } from '../components.js';
import { setTitle } from '../nav.js';

export default function packagesPage(root, { query }) {
  setTitle('Health packages');
  const pkgs = store.items.filter((i) => i.type === 'package');
  const tags = [...new Set(pkgs.map((p) => p.tag).filter(Boolean))];
  let tag = query.get('for') || '';

  render(root, html`
    <div class="container">
      <div class="page-head"><h1>Health checkup packages</h1><p>Complete checkups at a much lower price than booking tests one by one</p></div>
      <div class="chips-scroll" id="tags" style="margin-top:16px">
        <button class="chip ${!tag ? 'active' : ''}" data-tag="">All packages</button>
        ${tags.map((t) => html`<button class="chip ${tag === t ? 'active' : ''}" data-tag="${t}">${t}</button>`)}
      </div>
      <div class="grid grid-3" id="list" style="margin-top:12px"></div>
    </div>`);

  const list = root.querySelector('#list');
  const apply = () => {
    const shown = pkgs.filter((p) => !tag || p.tag === tag).sort((a, b) => (b.popular - a.popular) || (a.sort - b.sort));
    render(list, html`${shown.map((p) => packageCard(p))}`);
    history.replaceState(null, '', `#/packages${tag ? `?for=${encodeURIComponent(tag)}` : ''}`);
  };
  root.querySelector('#tags').addEventListener('click', (e) => {
    const b = e.target.closest('[data-tag]'); if (!b) return;
    tag = b.dataset.tag;
    root.querySelectorAll('#tags .chip').forEach((c) => c.classList.toggle('active', c === b));
    apply();
  });
  apply();
}
