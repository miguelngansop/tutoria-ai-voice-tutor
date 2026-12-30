import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { demoMode } from "@/lib/demo";

// App routes that require an authenticated session. Everything else (landing,
// /login, /welcome onboarding) stays public.
const PROTECTED = [
  "/dashboard",
  "/materials",
  "/tutor",
  "/quizzes",
  "/flashcards",
  "/progress",
  "/settings",
];

/**
 * Next.js 16 Proxy (formerly "middleware"). Runs on every matched request to:
 *   1. refresh the Supabase auth session cookie (getUser revalidates the token),
 *   2. gate the authenticated app routes,
 *   3. keep already-signed-in users out of /login.
 *
 * Defaults to the Node.js runtime in Next 16, which @supabase/ssr needs.
 */
export async function proxy(request: NextRequest) {
  // Pass-through response we attach any refreshed auth cookies to.
  let response = NextResponse.next({ request });
  if (demoMode) {
    // No accounts in demo mode, so the sign-in form could only fail.
    return request.nextUrl.pathname === "/login"
      ? NextResponse.redirect(new URL("/dashboard", request.url))
      : response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Do not run code between createServerClient and getUser — getUser() is what
  // refreshes an expired token and writes the new cookies via setAll above.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isProtected = PROTECTED.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );

  if (!user && isProtected) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  matcher: [
    // Everything except API routes (they auth themselves), Next internals,
    // and static asset files.
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
