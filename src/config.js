/**
 * Public settings for the browser. The publishable key is meant to be public:
 * what each user can read or write is enforced by row-level security in the database.
 * Override with VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY (e.g. for a staging project).
 */
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://owbkhrdsucyexlvlrdca.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_ZdQDWkZgorSuRJlu2a-Ghw_H0n3CBJl';

/** Market-data API (Supabase Edge Function "api"). */
export const API_URL = `${SUPABASE_URL}/functions/v1/api`;
