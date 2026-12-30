"use client";

import { useState } from "react";
import {
  GraduationCap,
  AudioLines,
  FileText,
  ScreenShare,
  Loader2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";

type Mode = "signin" | "signup";

/** Read the post-login destination set by the proxy (?next=/protected/path). */
function destination() {
  if (typeof window === "undefined") return "/dashboard";
  return new URLSearchParams(window.location.search).get("next") || "/dashboard";
}

export default function LoginPage() {
  const t = useTranslations("login");
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error } =
      mode === "signin"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password });
    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }
    // Full navigation so the proxy re-runs with the fresh session cookie.
    window.location.assign(destination());
  }

  async function handleGoogle() {
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}${destination()}` },
    });
    if (error) setError(error.message);
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  const submitLabel = loading
    ? mode === "signin"
      ? t("signingIn")
      : t("creatingAccount")
    : mode === "signin"
      ? t("signIn")
      : t("signUp");

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Form side */}
      <div className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand text-white">
              <GraduationCap className="h-5 w-5" />
            </div>
            <span className="text-[19px] font-semibold tracking-[-0.02em]">tutoria</span>
          </div>

          <h1 className="mt-8 text-[24px] font-semibold tracking-[-0.02em]">
            {t("title")}
          </h1>
          <p className="mt-1 text-[14px] text-muted">{t("subtitle")}</p>

          <button
            onClick={handleGoogle}
            type="button"
            className="mt-7 flex h-11 w-full items-center justify-center gap-2.5 rounded-full border border-line bg-surface text-[14px] font-medium transition hover:bg-surface-2"
          >
            <GoogleIcon /> {t("continueGoogle")}
          </button>

          <div className="my-5 flex items-center gap-3 text-[12px] text-faint">
            <span className="h-px flex-1 bg-line" /> {t("or")}{" "}
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3">
            <input
              type="email"
              required
              autoComplete="email"
              placeholder={t("emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-11 rounded-xl border border-line bg-surface px-3.5 text-[14px] outline-none focus:border-brand"
            />
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              placeholder={t("passwordPlaceholder")}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 rounded-xl border border-line bg-surface px-3.5 text-[14px] outline-none focus:border-brand"
            />

            {error && (
              <p className="rounded-lg bg-danger/[0.08] px-3 py-2 text-[13px] text-danger">
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="mt-1 w-full"
              disabled={loading}
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </form>

          <p className="mt-5 text-center text-[13px] text-muted">
            {mode === "signin"
              ? t.rich("newHere", {
                  link: (chunks) => (
                    <button
                      type="button"
                      onClick={() => switchMode("signup")}
                      className="font-medium text-brand hover:underline"
                    >
                      {chunks}
                    </button>
                  ),
                })
              : t.rich("haveAccount", {
                  link: (chunks) => (
                    <button
                      type="button"
                      onClick={() => switchMode("signin")}
                      className="font-medium text-brand hover:underline"
                    >
                      {chunks}
                    </button>
                  ),
                })}
          </p>
        </div>
      </div>

      {/* Brand side */}
      <div className="relative hidden flex-1 overflow-hidden bg-gradient-to-br from-brand to-[#16271e] lg:block">
        <div className="flex h-full flex-col justify-center px-14 text-white">
          <h2 className="max-w-md text-[30px] font-semibold leading-tight tracking-[-0.02em]">
            {t("brandTitle")}
          </h2>
          <p className="mt-4 max-w-sm text-[15px] text-white/70">
            {t("brandSubtitle")}
          </p>
          <div className="mt-9 flex flex-col gap-3">
            {[
              { id: "upload", icon: FileText, label: t("feature1") },
              { id: "voice", icon: AudioLines, label: t("feature2") },
              { id: "screen", icon: ScreenShare, label: t("feature3") },
            ].map((f) => (
              <div key={f.id} className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-white/10">
                  <f.icon className="h-[18px] w-[18px]" />
                </div>
                <span className="text-[14px] text-white/90">{f.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z" />
    </svg>
  );
}
