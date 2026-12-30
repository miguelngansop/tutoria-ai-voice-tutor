import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";

const SUPPORTED = ["en", "fr"];

// Locale comes from a cookie (no locale-prefixed routes). Defaults to English.
export default getRequestConfig(async () => {
  const cookie = (await cookies()).get("locale")?.value;
  const locale = cookie && SUPPORTED.includes(cookie) ? cookie : "en";
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
