import { CONFIG, DEMO_MODE } from '../config.js';

// A visitor who isn't signed in gets the same public data as everyone else, so ask for it at
// once, while the Supabase client is still downloading. Signed-in users (whose stored session
// may show them more, e.g. an admin's hidden coupons) wait for the client as before.
function prefetchPublic() {
  try { if (Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k))) return null; } catch { return null; }
  const get = (q) => fetch(`${CONFIG.SUPABASE_URL}/rest/v1/${q}`, { headers: { apikey: CONFIG.SUPABASE_ANON_KEY } })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))));
  const pre = {
    getSettings: get('settings?select=data&id=eq.1').then((rows) => rows[0]?.data || {}),
    listItems: get('items?select=*&order=sort.asc,name.asc&active=eq.true'),
    listOffers: get('offers?select=*&order=created_at.desc&active=eq.true'),
  };
  for (const p of Object.values(pre)) p.catch(() => {}); // a failure falls back to the normal call
  return pre;
}

async function live() {
  const pre = prefetchPublic();
  // both files load in parallel; the Supabase client is a pinned copy (npm run vendor)
  const [{ createClient }, { makeSupabaseApi }] = await Promise.all([import('../vendor/supabase.js'), import('./supabase.js')]);
  const client = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  const api = makeSupabaseApi(client, CONFIG, {
    newClient: () => createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'td-new-staff' } }),
  });
  if (pre) {
    for (const [name, early] of Object.entries(pre)) {
      const normal = api[name].bind(api);
      let once = early; // used for the first plain call only (the start-up load)
      api[name] = (opts) => {
        if (!once || opts) return normal(opts);
        const p = once; once = null;
        return p.catch(() => normal());
      };
    }
  }
  return api;
}

export const api = DEMO_MODE ? (await import('./demo.js')).demoApi : await live();
