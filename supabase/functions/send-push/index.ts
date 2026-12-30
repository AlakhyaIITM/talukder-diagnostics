// send-push: sends one row of public.notifications to the phones of the people it is for.
// Called by the database (pg_net, trigger push_dispatch) with { id }. It only ever sends a row that has
// not been sent, and marks it sent first, so a repeated or outside call can't send anything twice.
// Only the database may call it: push_dispatch sends public.push_config.caller_secret in the x-push-secret
// header, and a call without that secret is refused before its body is read
// (supabase/migrations/20270114000000_push_caller_secret.sql; run it before deploying this version).
// Secrets (Supabase → Edge Functions → Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT.
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2.49.4';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const VAPID_PUBLIC = Deno.env.get('VAPID_PUBLIC_KEY'), VAPID_PRIVATE = Deno.env.get('VAPID_PRIVATE_KEY');
if (VAPID_PUBLIC && VAPID_PRIVATE) webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') || 'mailto:talukders.diagnostics@gmail.com', VAPID_PUBLIC, VAPID_PRIVATE);

const OFF_UNLESS_CHOSEN = new Set(['offers']); // marketing: only for those who turned it on
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
// compares every character, so the time taken doesn't tell how much of the secret matched
const sameText = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  // the database's own call only: the secret it sends must be the one it keeps in push_config
  const given = req.headers.get('x-push-secret') || '';
  if (!given) return json({ error: 'not allowed' }, 401);
  const { data: cfg } = await sb.from('push_config').select('caller_secret').eq('id', 1).maybeSingle();
  if (!cfg?.caller_secret || !sameText(given, String(cfg.caller_secret))) return json({ error: 'not allowed' }, 401);
  // keys not set yet: leave the row unsent (nothing is lost; it is cleared after 30 days)
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) return json({ error: 'VAPID keys are not set' }, 503);
  let id: number;
  try { id = Number((await req.json()).id); } catch { return json({ error: 'bad body' }, 400); }
  if (!Number.isInteger(id)) return json({ error: 'bad id' }, 400);

  // claim the row: only an unsent one, only once
  const { data: n } = await sb.from('notifications').update({ sent_at: new Date().toISOString() }).eq('id', id).is('sent_at', null).select().maybeSingle();
  if (!n) return json({ skipped: true });

  let people = sb.from('profiles').select('id, notify_prefs');
  if (n.user_id) people = people.eq('id', n.user_id);
  else if (n.audience === 'admins') people = people.eq('role', 'admin');
  else if (n.audience === 'offers') people = people.eq('role', 'customer');
  else return json({ skipped: 'no audience' });
  const { data: list, error: e1 } = await people;
  if (e1) { await sb.from('notifications').update({ error: e1.message }).eq('id', id); return json({ error: e1.message }, 500); }

  const wants = (p: { id: string; notify_prefs: Record<string, boolean> | null }) => {
    if (n.exclude_user && p.id === n.exclude_user) return false;
    const v = p.notify_prefs?.[n.kind];
    return OFF_UNLESS_CHOSEN.has(n.kind) ? v === true : v !== false;
  };
  const ids = (list || []).filter(wants).map((p) => p.id);
  if (!ids.length) { await sb.from('notifications').update({ sent_count: 0 }).eq('id', id); return json({ sent: 0 }); }

  const subs: { id: string; endpoint: string; p256dh: string; auth: string }[] = [];
  for (let i = 0; i < ids.length; i += 200) { // the offers audience can be every customer
    const { data } = await sb.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', ids.slice(i, i + 200));
    subs.push(...(data || []));
  }
  const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.dedupe || `${n.kind}-${n.id}` });
  const results = await Promise.allSettled(subs.map((s) =>
    webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: 'high' })));

  // a phone that uninstalled or turned notifications off: forget it
  const gone = subs.filter((_, i) => { const r = results[i]; return r.status === 'rejected' && [404, 410].includes((r.reason as { statusCode?: number })?.statusCode ?? 0); });
  if (gone.length) await sb.from('push_subscriptions').delete().in('id', gone.map((s) => s.id));
  const sent = results.filter((r) => r.status === 'fulfilled').length;
  const failed = results.filter((r, i) => r.status === 'rejected' && !gone.includes(subs[i]));
  // only the status code: the reply text comes from the push service at the phone's address, and the
  // person the message was for can read this row
  const code = (r: PromiseSettledResult<unknown>) => Number((r as PromiseRejectedResult).reason?.statusCode) || 0;
  await sb.from('notifications').update({ sent_count: sent, error: failed.length ? `${failed.length} failed (HTTP ${code(failed[0]) || 'no reply'})` : null }).eq('id', id);
  return json({ sent, gone: gone.length, failed: failed.length });
});
