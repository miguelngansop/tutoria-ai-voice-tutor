"use client";

import { createClient } from "@/lib/supabase/client";

/**
 * Sign the user out of Supabase, then hard-navigate to /login.
 * A full navigation (not router.push) guarantees the proxy re-runs and all
 * server components re-render without the stale session.
 */
export async function logout() {
  await createClient().auth.signOut();
  window.location.assign("/login");
}
