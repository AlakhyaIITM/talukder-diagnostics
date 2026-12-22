// Navigation helpers used by pages (kept separate from app.js to avoid circular imports).
import { store } from './store.js';

export function go(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export function setTitle(t) {
  const lab = store.settings.lab_name || "Talukder's Diagnostics";
  document.title = t ? `${t} · ${lab}` : `${lab} — Blood tests with free home collection`;
}
