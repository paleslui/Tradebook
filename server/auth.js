/**
 * Login check for the API: the browser sends its Supabase access token, we ask Supabase who it belongs to.
 * Results are cached for a minute so playback doesn't hit Supabase on every request.
 */
import { httpError } from './errors.js';

const cache = new Map(); // token -> { user, until }

export const supabaseConfig = () => ({
  url: (process.env.SUPABASE_URL || '').replace(/\/$/, ''),
  key: process.env.SUPABASE_PUBLISHABLE_KEY || '',
});

export async function getUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw httpError(401, 'Please log in.');

  const hit = cache.get(token);
  if (hit && hit.until > Date.now()) return hit.user;

  const { url, key } = supabaseConfig();
  if (!url || !key) throw httpError(500, 'Server is missing SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY.');
  const res = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: `Bearer ${token}`, apikey: key } });
  if (!res.ok) throw httpError(401, 'Your login has expired. Please log in again.');
  const user = await res.json();

  if (cache.size > 2000) cache.clear();
  cache.set(token, { user, until: Date.now() + 60e3 });
  return user;
}

/** Owners may use paid data sources (OWNER_EMAILS=comma,separated). */
export function isOwner(user) {
  const owners = (process.env.OWNER_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(user?.email) && owners.includes(user.email.toLowerCase());
}
