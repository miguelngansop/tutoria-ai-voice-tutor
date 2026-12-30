"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { RotateCcw, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Interactive island for the document detail page (Re-index / Delete). */
export function DocActions({ docId }: { docId: string }) {
  const t = useTranslations("materials");
  const router = useRouter();
  const [reindexing, setReindexing] = useState(false);

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="secondary"
        onClick={() => {
          setReindexing(true);
          setTimeout(() => setReindexing(false), 2200);
        }}
        disabled={reindexing}
      >
        {reindexing ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" /> {t("reindexing")}
          </>
        ) : (
          <>
            <RotateCcw className="h-4 w-4" /> {t("reindex")}
          </>
        )}
      </Button>
      <Button
        variant="ghost"
        className="text-danger hover:bg-danger/10"
        onClick={() => {
          if (confirm(t("deleteConfirm"))) router.push("/materials");
        }}
      >
        <Trash2 className="h-4 w-4" /> {t("delete")}
      </Button>
      <span className="sr-only">{docId}</span>
    </div>
  );
}
