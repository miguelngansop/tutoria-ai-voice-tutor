"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { KeyRound, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The reader's one way in: type the code printed in their copy, and that
 * title's assistant is theirs. No upload, no file — the publisher indexed the
 * book, the printer put the code on paper.
 *
 * Mounted in the /materials header next to Import. Import stays for owners
 * (a publisher's own account, or a student's personal binder); this is for
 * everyone who bought the book.
 */
export function ActivateTitle({
  onActivated,
}: {
  onActivated: (title: { studySetId: string; name: string }) => void;
}) {
  const t = useTranslations("materials");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function activate() {
    const raw = code.trim();
    if (!raw || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/titles/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: raw }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setMsg({
          kind: "ok",
          text: data.alreadyYours
            ? t("activateAlreadyYours", { name: data.name })
            : t("activateSuccess", { name: data.name }),
        });
        setCode("");
        onActivated({ studySetId: data.studySetId, name: data.name });
        return;
      }
      // The route names the failure; we say it in the reader's words.
      const key =
        data.error === "code_invalid"
          ? "activateErrInvalid"
          : data.error === "code_unknown"
            ? "activateErrUnknown"
            : data.error === "code_taken"
              ? "activateErrTaken"
              : "activateErrGeneric";
      setMsg({ kind: "err", text: t(key) });
    } catch {
      setMsg({ kind: "err", text: t("activateErrGeneric") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <label className="relative">
          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && activate()}
            placeholder={t("activateCodePlaceholder")}
            aria-label={t("activateTitle")}
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className="h-9 w-[190px] rounded-full border border-line bg-surface pl-9 pr-3 font-mono text-[13px] uppercase tracking-wide outline-none placeholder:normal-case placeholder:tracking-normal placeholder:text-faint focus:border-brand"
          />
        </label>
        <Button variant="secondary" size="sm" onClick={activate} disabled={busy || !code.trim()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {busy ? t("activating") : t("activateButton")}
        </Button>
      </div>
      {msg && (
        <p
          role="status"
          className={cn(
            "text-[12px]",
            msg.kind === "ok" ? "text-emerald" : "text-danger"
          )}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}
