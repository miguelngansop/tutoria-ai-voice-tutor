/**
 * Demo mode: on when Supabase is not configured. The app then skips sign-in and
 * fills its screens with the sample data in `mock-data.ts`, so anyone can look
 * around without an account or an API key. Nothing is saved.
 */
export const demoMode = !process.env.NEXT_PUBLIC_SUPABASE_URL;
