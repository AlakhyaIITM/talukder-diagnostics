// Runs tests/live.test.mjs against the LOCAL Supabase started with `npx supabase start`.
// Usage: npm run test:local      (add --reset to rebuild the DB from migrations + seed first)
import { execSync, spawnSync } from 'node:child_process';

const sh = (cmd) => execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
if (process.argv.includes('--reset')) {
  console.log('Resetting local database (migrations + seed)…');
  execSync('npx supabase db reset', { stdio: 'inherit' });
}
const env = Object.fromEntries(sh('npx supabase status -o env').split(/\r?\n/)
  .map((l) => l.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]]));
const url = env.API_URL, anon = env.ANON_KEY || env.PUBLISHABLE_KEY, service = env.SERVICE_ROLE_KEY || env.SECRET_KEY;
if (!url || !anon || !service) { console.error('Could not read local Supabase keys. Is `npx supabase start` running?\n', env); process.exit(2); }

const r = spawnSync(process.execPath, ['tests/live.test.mjs'], {
  stdio: 'inherit', env: { ...process.env, SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_KEY: service },
});
process.exit(r.status ?? 1);
