"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { KeyRound, Loader2, BookOpen, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

/**
 * The reader's front door: the code printed in their book.
 *
 * PUBLIC on purpose. The reader sees WHICH book the code opens before being
 * asked for an account — asking someone to sign up before telling them what for
 * is how you lose them on the doorstep. Only the activation itself needs a
 * session, and the sign-up link carries the code back here so the flow resumes
 * where it stopped.
 */
type Preview = { name: string; publisher: string | null; edition: string | null };

export default function ActivatePage() {
  const t = useTranslations("activate");
  const m = useTranslations("materials");
  const router = useRouter();
  const params = useSearchParams();

  const [code, setCode] = useState(params.get("code") ?? "");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setSignedIn(!!data.user))
      .catch(() => setSignedIn(false));
  }, []);

  const errorFor = useCallback(
    (key: unknown) =>
      key === "code_invalid" ? m("activateErrInvalid")
      : key === "code_unknown" ? m("activateErrUnknown")
      : key === "code_exhausted" ? t("errExhausted")
      : m("activateErrGeneric"),
    [m, t]
  );

  /** Ask what a code opens. Pure: it returns the answer instead of setting
   *  state, so the effect below can await before touching React. */
  const fetchPreview = useCallback(
    async (value: string): Promise<{ ok: true; data: Preview } | { ok: false; error: string }> => {
      try {
        const res = await fetch(`/api/titles/preview?code=${encodeURIComponent(value)}`);
        const data = await res.json().catch(() => ({}));
        return res.ok ? { ok: true, data } : { ok: false, error: errorFor(data.error) };
      } catch {
        return { ok: false, error: m("activateErrGeneric") };
      }
    },
    [errorFor, m]
  );

  async function look(raw: string) {
    const value = raw.trim();
    if (!value) return;
    setBusy(true); setError(null); setPreview(null);
    const r = await fetchPreview(value);
    if (r.ok) setPreview(r.data); else setError(r.error);
    setBusy(false);
  }

  // A code in the URL (a QR in the book points straight here) resolves on load.
  // The first statement is an await, so nothing sets state synchronously inside
  // the effect; `cancelled` stops a late response from writing to a gone page.
  useEffect(() => {
    const fromUrl = params.get("code")?.trim();
    if (!fromUrl) return;
    let cancelled = false;
    (async () => {
      const r = await fetchPreview(fromUrl);
      if (cancelled) return;
      if (r.ok) setPreview(r.data); else setError(r.error);
    })();
    return () => { cancelled = true; };
  }, [params, fetchPreview]);

  async function activate() {
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/titles/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) router.push(`/tutor?set=${data.studySetId}`);
      else setError(errorFor(data.error));
    } catch {
      setError(m("activateErrGeneric"));
    } finally {
      setBusy(false);
    }
  }

  // Carry the code through sign-up so the reader lands back here, resolved.
  const signUpHref = `/login?next=${encodeURIComponent(`/activer?code=${code.trim()}`)}`;

  return (
    <main className="mx-auto flex min-h-[80vh] max-w-lg flex-col justify-center gap-6 px-6 py-16">
      <div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-medium text-muted">
          <BookOpen className="h-3.5 w-3.5 text-emerald" /> {t("badge")}
        </span>
        <h1 className="mt-4 text-[32px] font-normal leading-tight tracking-[-0.02em]">
          {t("title")}
        </h1>
        <p className="mt-2 text-[15px] text-muted">{t("sub")}</p>
      </div>

      <div className="flex flex-col gap-2">
        <label className="relative">
          <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input
            value={code}
            onChange={(e) => { setCode(e.target.value); setPreview(null); setError(null); }}
            onKeyDown={(e) => e.key === "Enter" && look(code)}
            placeholder={m("activateCodePlaceholder")}
            aria-label={t("title")}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoFocus
            className="h-12 w-full rounded-2xl border border-line bg-surface pl-10 pr-3 font-mono text-[15px] uppercase tracking-wide outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-faint focus:border-brand"
          />
        </label>
        {!preview && (
          <Button variant="primary" size="lg" onClick={() => look(code)} disabled={busy || !code.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {t("check")}
          </Button>
        )}
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
      </div>

      {preview && (
        <div className="flex flex-col gap-4 rounded-card border border-line bg-surface p-5 shadow-card">
          <div>
            <p className="text-[12px] uppercase tracking-[0.08em] text-faint">{t("opens")}</p>
            <p className="mt-1 text-[18px] font-semibold">{preview.name}</p>
            <p className="mt-0.5 text-[13px] text-muted">
              {[preview.publisher, preview.edition].filter(Boolean).join(" · ")}
            </p>
          </div>

          {signedIn === null ? (
            <Loader2 className="h-4 w-4 animate-spin text-faint" />
          ) : signedIn ? (
            <Button variant="primary" size="lg" onClick={activate} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {m("activateButton")} <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <div className="flex flex-col gap-2">
              <p className="text-[13px] text-muted">{t("needAccount")}</p>
              <Link href={signUpHref}>
                <Button variant="primary" size="lg" className="w-full">
                  {t("createAccount")} <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
