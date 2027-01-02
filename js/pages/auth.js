// Login and register (phone + password). Used for #/login and #/register.
import { html, render, $, toast, busy, formData, validPhone, normalizePhone, waLink } from '../ui.js';
import { api } from '../api/index.js';
import { store, notify, isAdmin, isCollector } from '../store.js';
import { go, setTitle } from '../nav.js';
import { POLICY_VERSION } from '../legal.js';
import { askAfterLogin } from '../app-card.js';

/** Only allow in-app redirects (#/...), never other sites. */
function safeNext(query) {
  const n = query.get('next') || '';
  return /^#\/[\w\-/?=&%.]*$/.test(n) && !/^#\/(login|register)/.test(n) ? n : '';
}

export default function authPage(root, { path, query }) {
  const isLogin = path === '/login';
  const next = safeNext(query);
  setTitle(isLogin ? 'Log in' : 'Create account');
  const s = store.settings;

  if (store.profile) { go(next || (isAdmin() ? '#/admin' : isCollector() ? '#/collector' : '#/account')); return; }

  const keep = next ? `?next=${encodeURIComponent(next)}` : '';
  render(root, html`
  <div class="container auth-wrap">
    <div class="auth-card card">
      <h1>${isLogin ? 'Welcome back' : 'Create your account'}</h1>
      <p class="muted">${isLogin ? 'Log in with your mobile number to book tests and see your reports.' : 'Book tests, track your samples and download reports — all in one place.'}</p>
      <form id="auth-form" novalidate>
        <div class="form-error" id="auth-error" role="alert" hidden></div>
        ${isLogin ? '' : html`<div class="field"><label for="f-name">Full name</label>
          <input id="f-name" name="name" autocomplete="name" required minlength="2" placeholder="e.g. Alakhya Sarkar…"></div>`}
        <div class="field"><label for="f-phone">Mobile number</label>
          <div class="phone-input"><span>+91</span><input id="f-phone" name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" required placeholder="10-digit number…"></div></div>
        <div class="field"><label for="f-pass">Password</label>
          <div class="pass-input">
            <input id="f-pass" name="password" type="password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required ${isLogin ? '' : 'minlength="8"'} placeholder="${isLogin ? 'Your password…' : 'At least 8 characters…'}">
            <button type="button" class="pass-toggle" data-toggle-pass aria-label="Show password" aria-pressed="false">Show</button>
          </div></div>
        ${isLogin ? '' : html`<label class="check consent"><input type="checkbox" name="consent" required> <span>I’m 18 or older, and I agree to the lab using my name and number for my account, as the <a href="#/privacy" target="_blank">Privacy policy</a> says.</span></label>`}
        <button class="btn btn-primary btn-lg btn-block" type="submit">${isLogin ? 'Log in' : 'Create account'}</button>
      </form>
      ${isLogin ? html`<p class="auth-alt small">Forgot your password? <a href="${waLink(s.whatsapp, 'Hello, I forgot my password for the website. Please reset it.')}" target="_blank" rel="noopener">Message us on WhatsApp</a> and we’ll reset it.</p>` : ''}
      <p class="auth-switch">${isLogin
        ? html`New here? <a href="#/register${keep}">Create an account</a>`
        : html`Already have an account? <a href="#/login${keep}">Log in</a>`}</p>
    </div>
  </div>`);

  const form = $('#auth-form');
  const err = $('#auth-error');
  const showError = (msg, field) => {
    err.textContent = msg; err.hidden = false;
    if (field) { const el = form.elements[field]; el?.setAttribute('aria-invalid', 'true'); el?.focus(); }
  };

  form.addEventListener('input', (e) => e.target.removeAttribute('aria-invalid'));
  form.addEventListener('click', (e) => {
    const t = e.target.closest('[data-toggle-pass]');
    if (!t) return;
    const inp = form.elements.password; const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    t.textContent = show ? 'Hide' : 'Show';
    t.setAttribute('aria-pressed', show); t.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.hidden = true;
    const d = formData(form);
    if (!isLogin && d.name.length < 2) return showError('Please enter your full name.', 'name');
    if (!validPhone(d.phone)) return showError('Please enter a valid 10-digit Indian mobile number.', 'phone');
    if (isLogin ? !d.password : (d.password || '').length < 8) return showError(isLogin ? 'Please enter your password.' : 'Password must be at least 8 characters.', 'password');
    if (!isLogin && !d.consent) return showError('Please tick the box to agree before we make your account.', 'consent');
    const btn = form.querySelector('[type=submit]');
    busy(btn, true, isLogin ? 'Logging in…' : 'Creating account…');
    try {
      const phone = normalizePhone(d.phone);
      store.profile = isLogin
        ? await api.signIn({ phone, password: d.password })
        : await api.signUp({ name: d.name, phone, password: d.password });
      if (!isLogin) await api.recordConsent({ purpose: 'account', policy_version: POLICY_VERSION }).catch((ex) => console.warn('Consent record:', ex.message)); // the account is already made
      notify();
      toast(isLogin ? `Welcome back, ${store.profile.name.split(' ')[0]}` : 'Account created');
      go(next || (isAdmin() ? '#/admin' : isCollector() ? '#/collector' : store.cart.length ? '#/checkout' : '#/account'));
      askAfterLogin(isAdmin() ? 'admin' : isCollector() ? 'collector' : 'customer').catch(() => {});
    } catch (ex) {
      busy(btn, false);
      showError(ex.message);
    }
  });
}
