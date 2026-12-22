// Placeholder for pages built in later phases.
import { html, render } from '../ui.js';

export default function (root, { path }) {
  const phase = path.startsWith('/admin') ? 'Phase 5' : path.startsWith('/account') ? 'Phase 4' : 'Phase 3';
  render(root, html`<div class="container empty">
    <h2>Coming soon</h2>
    <p>This page (<code>${path}</code>) is built in ${phase} of the plan.</p>
    <a class="btn btn-primary" href="#/tests">Browse tests</a></div>`);
}
