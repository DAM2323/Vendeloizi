import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/server/env";
import { SESSION_COOKIE_OPTIONS } from "@/lib/server/supabase";

/** Refreshes the session cookie. Not the security boundary: pages, actions and routes check again. */
export async function proxy(request: NextRequest) {
  const env = supabaseEnv();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
      },
    },
  });
  const { data } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isPrivate = pathname === "/app" || pathname.startsWith("/app/") || pathname === "/onboarding";
  // Server actions answer UNAUTHENTICATED themselves; a redirect here would look like a lost connection.
  if (isPrivate && !data.user && !request.headers.has("next-action")) {
    const redirect = NextResponse.redirect(new URL("/login", request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }
  return response;
}

// API routes refresh their own cookies, and matching them would buffer uploads here.
export const config = {
  matcher: ["/((?!api|_next/static|_next/image|.*\\.(?:ico|png|jpg|jpeg|svg|webp)$).*)"],
};
