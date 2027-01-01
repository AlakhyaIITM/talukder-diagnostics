// New Year 2027, for one day only: the first time the site is opened on 1 January (India time), confetti
// bursts from both lower corners and a greeting shows, then everything removes itself. Nothing can be
// tapped on it, so it never gets in the way. With reduced motion: fewer pieces drifting slowly down, no bursts.
// This file, and the two lines in app.js that load it, are deleted after the day.
const DAY = '2027-01-01';
const SEEN = 'td_newyear_2027';
const istToday = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);

export function newYear() {
  if (istToday() !== DAY || navigator.webdriver) return;
  const again = /[?&]newyear\b/.test(location.search); // ?newyear plays it again (to check it on a phone)
  try { if (localStorage.getItem(SEEN) && !again) return; } catch { return; }
  // only while the page is on screen: an app opened behind its start-up screen, or a tab in the background,
  // waits until it is seen, and counts it as seen only then
  const play = () => {
    if (document.visibilityState !== 'visible') return;
    document.removeEventListener('visibilitychange', play);
    try { localStorage.setItem(SEEN, '1'); } catch { /* still show it */ }
    setTimeout(() => {
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      greet(still);
      confetti(still);
    }, 250); // after the first page has drawn
  };
  document.addEventListener('visibilitychange', play);
  play();
}

function greet(still) {
  const box = document.createElement('div');
  box.setAttribute('role', 'status');
  box.style.cssText = 'position:fixed;inset:0;z-index:120;display:grid;place-items:center;pointer-events:none;padding:24px';
  box.innerHTML = `<div style="text-align:center;padding:28px 36px;border-radius:24px;background:rgba(255,255,255,.92);
    box-shadow:0 0 0 1px rgba(0,0,0,.05),0 24px 60px rgba(0,0,0,.18);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);
    opacity:0;transform:scale(.96);transition:opacity 320ms cubic-bezier(.23,1,.32,1),transform 320ms cubic-bezier(.23,1,.32,1)">
    <div style="font-size:clamp(2rem,7vw,3.25rem);font-weight:700;line-height:1.05;letter-spacing:-.02em;color:#0b5e58;text-wrap:balance">Happy New Year 2027</div>
    <div style="margin-top:10px;font-size:1rem;color:#4b5563">From all of us at Talukder’s Diagnostics</div></div>`;
  document.body.append(box);
  const card = box.firstElementChild;
  if (still) card.style.transform = 'none';
  requestAnimationFrame(() => requestAnimationFrame(() => { card.style.opacity = '1'; card.style.transform = 'none'; }));
  setTimeout(() => { card.style.transition = 'opacity 260ms ease, transform 260ms ease'; card.style.opacity = '0'; if (!still) card.style.transform = 'scale(.98)'; }, 3600);
  setTimeout(() => box.remove(), 4000);
}

function confetti(still) {
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:119;pointer-events:none';
  document.body.append(c);
  const g = c.getContext('2d');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  let W = 0, H = 0;
  const size = () => { W = innerWidth; H = innerHeight; c.width = W * dpr; c.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size(); addEventListener('resize', size);
  const colors = ['#0f766e', '#2aa198', '#e0a526', '#f2c14e', '#d9604c', '#7aa6d8'];
  const n = still ? (W < 600 ? 45 : 70) : (W < 600 ? 110 : 170);
  const bits = Array.from({ length: n }, (_, i) => {
    // reduced motion: no bursts and no spin, a few pieces drift slowly down from the top
    if (still) return { x: Math.random() * W, y: Math.random() * H * 0.55 - 30, vx: 0, vy: 1.6 + Math.random() * 1.6, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
      r: Math.random() * 6.3, vr: 0, t: 0, vt: 0, col: colors[i % colors.length], delay: 0, calm: true };
    // each piece is aimed: up to somewhere between the middle and the top of this screen, and across a
    // share of its width, so the bursts fill a phone as well as a wide screen (gravity 0.32, drag 1% a frame)
    const left = i % 2 === 0;
    const rise = H * (0.6 + Math.random() * 0.4), vy = -Math.sqrt(0.64 * rise) * 1.2, peak = -vy / 0.32;
    const vx = (W * (0.1 + Math.random() * 0.9)) / (peak * 1.5) * (left ? 1 : -1);
    return { x: left ? -10 : W + 10, y: H * 0.85, vx, vy, w: 6 + Math.random() * 6, h: 8 + Math.random() * 8,
      r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.3, t: Math.random() * 6.3, vt: 0.08 + Math.random() * 0.12,
      col: colors[i % colors.length], delay: Math.random() * 180 };
  });
  const start = performance.now(), LIFE = still ? 4200 : 3800, FADE = 700;
  let last = start;
  const frame = (now) => {
    const dt = Math.min((now - last) / 16.7, 2.5); last = now;
    const age = now - start;
    g.clearRect(0, 0, W, H);
    g.globalAlpha = age > LIFE - FADE ? Math.max(0, (LIFE - age) / FADE) : still ? Math.min(1, age / 400) : 1; // the calm version fades in where it is
    for (const b of bits) {
      if (age < b.delay) continue;
      if (b.calm) b.y += b.vy * dt;
      else {
        b.vx *= 0.99 ** dt; b.vy = b.vy * 0.99 ** dt + 0.32 * dt; // air drag, then gravity
        b.x += b.vx * dt + Math.sin(b.t) * 0.6; b.y += b.vy * dt; b.r += b.vr * dt; b.t += b.vt * dt;
      }
      if (b.y > H + 20) continue;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.scale(1, Math.cos(b.t)); // the flutter: a flat piece turning over
      g.fillStyle = b.col; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore();
    }
    if (age < LIFE) requestAnimationFrame(frame);
    else { removeEventListener('resize', size); c.remove(); }
  };
  requestAnimationFrame(frame);
}
