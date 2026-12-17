import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The app is fully static: data lives in Supabase, market data comes from the "api" Edge Function.
export default defineConfig({
  plugins: [react()],
});
