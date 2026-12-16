import { createClient } from '@supabase/supabase-js';

let client = null;

/** The server hands out the Supabase URL and publishable key, so one build works everywhere. */
export async function initSupabase() {
  if (client) return client;
  let cfg;
  try {
    cfg = await (await fetch('/api/config')).json();
  } catch {
    throw new Error('Could not reach the Tradebook server.');
  }
  if (!cfg.supabaseUrl || !cfg.supabaseKey) {
    throw new Error('The server is missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY in its .env file.');
  }
  client = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}

export const supabase = () => client;

/** Authorization header for our own API. */
export async function authHeader() {
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
