import { CONFIG, DEMO_MODE } from '../config.js';

async function live() {
  const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
  const { makeSupabaseApi } = await import('./supabase.js');
  const client = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  return makeSupabaseApi(client, CONFIG);
}

export const api = DEMO_MODE ? (await import('./demo.js')).demoApi : await live();
