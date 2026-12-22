import { DEMO_MODE } from '../config.js';

export const api = DEMO_MODE
  ? (await import('./demo.js')).demoApi
  : (await import('./supabase.js')).supabaseApi;
