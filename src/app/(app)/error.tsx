"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/**
 * Segment-level crash net for the signed-in app. Without this file, an
 * unexpected render error anywhere under (app) falls through to Next's default
 * error screen and the student loses the page entirely.
 *
 * NOTE: the retry prop is `unstable_retry` in Next 16 (it was `reset` in
 * earlier versions) — see node_modules/next/dist/docs/01-app/03-api-reference/
 * 03-file-conventions/error.md.
 */
export default function AppError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  const t = useTranslations("common");

  useEffect(() => {
    // The digest is the only safe correlator in production — the message itself
    // is redacted by Next in prod builds.
    console.error("[app] segment error:", error.digest ?? "", error);
  }, [error]);

  return (
    <div className="grid min-h-[50vh] place-items-center p-6">
      <div className="max-w-sm rounded-card border border-line bg-surface p-6 text-center shadow-card">
        <h2 className="text-[15px] font-semibold">{t("errorTitle")}</h2>
        <p className="mt-1 text-[13px] text-muted">{t("errorBody")}</p>
        <Button className="mt-4" onClick={() => unstable_retry()}>
          {t("errorRetry")}
        </Button>
      </div>
    </div>
  );
}
