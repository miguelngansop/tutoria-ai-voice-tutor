import { createBrowserClient } from "@supabase/ssr";
import { demoMode } from "@/lib/demo";

/** Supabase client for Client Components (browser). */
export function createClient() {
  // In demo mode there is no session, so getUser() returns null without a request.
  if (demoMode) return createBrowserClient("http://localhost:54321", "demo");
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
