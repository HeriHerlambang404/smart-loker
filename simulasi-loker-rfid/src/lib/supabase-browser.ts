"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let cachedBrowserClient: SupabaseClient | null = null;

export function getSupabaseBrowser(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
    ""
  ).trim();

  if (!url || !key) return null;

  if (!cachedBrowserClient) {
    cachedBrowserClient = createClient(url, key, {
      realtime: {
        params: {
          eventsPerSecond: 5,
        },
      },
    });
  }
  return cachedBrowserClient;
}
