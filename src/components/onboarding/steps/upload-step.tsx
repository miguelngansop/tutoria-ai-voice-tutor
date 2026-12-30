"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { UploadDropzone, type ReadyDoc } from "@/components/onboarding/upload-dropzone";

/** ④ Premier support — the "wow": import (or sample) → live pipeline. */
export function UploadStep({
  sample,
  onReady,
  onNext,
}: {
  sample: boolean;
  onReady: (doc: ReadyDoc) => void;
  onNext: () => void;
}) {
  const t = useTranslations("onboarding");
  const [ready, setReady] = useState(false);
  const [useSample, setUseSample] = useState(sample);

  function handleReady(doc: ReadyDoc) {
    setReady(true);
    onReady(doc);
  }

  return (
    <div className="mx-auto max-w-xl">
      <h1
        id="onboarding-heading"
        tabIndex={-1}
        className="text-center text-[26px] font-semibold tracking-[-0.02em] outline-none"
      >
        {t("upload.title")}
      </h1>
      <p className="mt-2 text-center text-[15px] text-muted">
        {t("upload.subtitle")}
      </p>

      <div className="mt-7">
        <UploadDropzone
          key={useSample ? "sample" : "file"}
          sample={useSample}
          onReady={handleReady}
        />
      </div>

      {!ready && !useSample && (
        <div className="mt-4 text-center">
          <button
            onClick={() => setUseSample(true)}
            className="text-[13px] font-medium text-muted transition-colors hover:text-ink"
          >
            {t("upload.sample")}
          </button>
        </div>
      )}

      {ready && (
        <div className="mt-7 flex justify-center animate-fade-up">
          <Button
            variant="primary"
            size="lg"
            className="w-full max-w-xs"
            onClick={onNext}
          >
            {t("continue")} <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
