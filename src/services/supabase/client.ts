import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Reusable Supabase Storage client preparation for VINOTH BOOKS (Vite + React + TypeScript).
 *
 * Security & Architecture Notes:
 * - Reads ONLY frontend-safe Vite environment variables:
 *   VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.
 * - NEVER use or expose Supabase secret keys or service_role keys in frontend code.
 * - Auth session persistence is disabled on the Supabase client so it never interferes
 *   with the existing Firebase Authentication and Firestore integrations.
 * - Preparation only: does not create buckets or upload, modify, or delete any files.
 */

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() || '';

let cachedClient: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabasePublishableKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) {
    return null;
  }
  if (!cachedClient) {
    cachedClient = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return cachedClient;
}

export const supabase: SupabaseClient | null = getSupabaseClient();
